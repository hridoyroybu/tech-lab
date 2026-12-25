import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { getRedisClient } from '../lib/redis';
import { isShuttingDown } from '../lib/lifecycle';
import { getCsvQueue } from '../queue/queue';

const router = Router();

/**
 * GET /health
 *
 * Lightweight health check for readiness/liveness probes. Returns uptime and
 * current timestamp. Docker compose and load balancers poll this endpoint to
 * determine if the service is ready to accept traffic.
 *
 * NOTE: This endpoint is mounted BEFORE the gateway guard so Docker health
 * checks work without HMAC headers. It intentionally does NOT expose sensitive
 * internals like database connectivity — that belongs on /metrics (guarded).
 */
async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_resolve, reject) => {
      setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
    }),
  ]);
}

router.get('/', async (_req: Request, res: Response) => {
  if (isShuttingDown()) {
    // Fail the probe while draining so no new traffic is routed here.
    res.status(503).json({ status: 'shutting_down', service: 'dataflow-hub' });
    return;
  }

  const checks = {
    postgres: { ok: false, message: 'not checked' },
    schema: { ok: false, message: 'not checked' },
    redis: { ok: false, message: 'not checked' },
    worker: { ok: false, message: 'not checked' },
  };

  try {
    await withTimeout(pool.query('SELECT 1'), 1500);
    checks.postgres = { ok: true, message: 'connected' };

    const { rows } = await withTimeout(
      pool.query(`
        SELECT
          to_regclass('public.jobs') IS NOT NULL
          AND to_regclass('public.external_user_mapping') IS NOT NULL
          AND to_regclass('public.job_events') IS NOT NULL AS ready
      `),
      1500,
    );
    checks.schema = rows[0]?.ready
      ? { ok: true, message: 'migrated' }
      : { ok: false, message: 'required tables are missing' };
  } catch (error) {
    checks.postgres = {
      ok: false,
      message: error instanceof Error ? error.message : 'connection failed',
    };
    checks.schema = { ok: false, message: 'schema check skipped' };
  }

  try {
    await withTimeout(getRedisClient().ping(), 1500);
    checks.redis = { ok: true, message: 'connected' };
  } catch (error) {
    checks.redis = {
      ok: false,
      message: error instanceof Error ? error.message : 'connection failed',
    };
  }

  // The API works without a worker, but nothing gets processed: uploads just
  // wait in the queue. Say so instead of reporting "ready".
  if (checks.redis.ok) {
    try {
      const queue = getCsvQueue();
      const [workers, counts] = await withTimeout(
        Promise.all([queue.getWorkers(), queue.getJobCounts('waiting', 'active', 'delayed')]),
        1500,
      );
      const queued = `${counts.active ?? 0} running, ${(counts.waiting ?? 0) + (counts.delayed ?? 0)} waiting`;
      checks.worker = workers.length > 0
        ? { ok: true, message: `${workers.length} listening · ${queued}` }
        : { ok: false, message: `not running, so uploads wait in the queue · ${queued}` };
    } catch (error) {
      checks.worker = { ok: false, message: error instanceof Error ? error.message : 'could not check' };
    }
  } else {
    checks.worker = { ok: false, message: 'unknown (Redis is down)' };
  }

  const ready = checks.postgres.ok && checks.schema.ok && checks.redis.ok && checks.worker.ok;

  res.json({
    status: ready ? 'ok' : 'degraded',
    service: 'dataflow-hub',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    checks,
  });
});

export { router as healthRouter };
