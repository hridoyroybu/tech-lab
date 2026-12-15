import express, { NextFunction, Request, Response } from 'express';
import { completeUpload, createShare, deleteFile, listFiles, openShared, revokeShares, startUpload, uploadPlan } from '../domains/files/file.service';
import { applyFault, listLinks } from '../platform/toxiproxy';
import { config } from '../config';
import { HttpError, badRequest, isShardFrozen } from '../lib/errors';
import { isUuid } from '../lib/uuid';
import { logger } from '../lib/logger';
import { catalog, closePools, isConnectionError, nodeCount, nodePool } from '../platform/db';
import { shardRouter } from '../platform/shard-router';
import { createAccount, getAccount, getLedger, listAccountsByOwner } from '../domains/accounts/account.service';
import { PROTECT_MODES, cacheStatus, closeCache, dropCachedSummary, getAccountSummary, invalidateAccount, resetCacheStats, updateSettings } from '../domains/cache/account-cache';
import { currentLsn, parseConsistency, readAccount, replicaStatus, setReplicaDelay } from '../domains/replica/read-consistency';
import { gatewayAuth, identityOf } from '../platform/gateway-auth';
import { OverloadGuard, parseHaproxyCsv } from '../platform/overload';
import { PspGuard } from '../platform/psp-guard';
import os from 'os';
import { notFound } from '../lib/errors';
import { createPayment, getPayment, listPayments } from '../domains/payments/payment.service';
import { checkInvariants } from '../domains/ledger/invariants';

type Handler = (req: Request, res: Response) => Promise<unknown>;
const ah = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

const CURRENCY_RE = /^[A-Z]{3}$/;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;
const MAX_AMOUNT_MINOR = 1_000_000_00; // 1,000,000.00 — keeps demo numbers sane

function uuidParam(req: Request, name: string): string {
  const v = req.params[name];
  if (!isUuid(v)) throw badRequest(`${name} must be a UUID`);
  return v;
}
function limitParam(req: Request): number {
  const n = Number(req.query['limit'] ?? 50);
  return Number.isInteger(n) ? Math.min(Math.max(n, 1), 200) : 50;
}

let draining = false;

// Per-replica overload protection (slice 5).
const overload = new OverloadGuard({ maxInflight: config.MAX_INFLIGHT, readShare: config.READ_SHARE });
const pspGuard = new PspGuard({
  maxInflight: config.PSP_MAX_INFLIGHT, failureThreshold: config.BREAKER_FAILURES, cooldownMs: config.BREAKER_COOLDOWN_MS,
});
function admitNewPayment() {
  const a = pspGuard.tryAcquire();
  if (!a.ok) {
    const msg = a.reason === 'CIRCUIT_OPEN'
      ? 'Card processor is failing; payments paused briefly (circuit open). Retry with the same Idempotency-Key.'
      : 'Too many card processor calls in flight on this replica. Retry with the same Idempotency-Key.';
    throw new HttpError(503, a.reason, msg, { retryAfterS: a.retryAfterS });
  }
  return a.release;
}

/**
 * Requests from the gateway carry a verified user: they may only touch their
 * own accounts (404 otherwise, so ids of other users' accounts don't leak).
 * Unsigned dev calls (drills, load tests) act as an operator.
 */
async function assertOwner(res: Response, accountId: string): Promise<void> {
  const who = identityOf(res);
  if (!who) return;
  const account = await getAccount(accountId);
  if (account.owner !== who.userId) throw notFound('Account');
}

export function buildApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  // While draining, ask the load balancer to drop keep-alive connections.
  app.use((_req, res, next) => { if (draining) res.set('Connection', 'close'); next(); });
  // Shed load before doing any work (incl. the gateway nonce write).
  app.use(overload.middleware());

  // ── Health ─────────────────────────────────────────────────────
  // live = process is up; ready = dependencies reachable, shard map loaded, not draining.
  app.get('/health/live', (_req, res) => { res.json({ status: 'ok' }); });
  app.get('/health/ready', ah(async (_req, res) => {
    if (draining) return res.status(503).json({ status: 'draining' });
    // Readiness = "this replica can do useful work": catalog + shard map.
    // A down shard node is reported but does NOT make the replica unready —
    // otherwise one bad node would pull every replica out of the load balancer
    // and take down the accounts on the healthy nodes too.
    try {
      await catalog().query('SELECT 1');
    } catch (err) {
      return res.status(503).json({ status: 'dependency_down', error: (err as Error).message });
    }
    if (!shardRouter.isLoaded) return res.status(503).json({ status: 'shard_map_not_loaded' });
    const probes = await Promise.all(Array.from({ length: nodeCount() }, (_, i) =>
      Promise.race([
        nodePool(i).query('SELECT 1').then(() => true, () => false),
        new Promise<boolean>(r => setTimeout(() => r(false), 800)),
      ])));
    const degradedNodes = probes.flatMap((ok, i) => (ok ? [] : [i]));
    return res.json({ status: degradedNodes.length ? 'degraded' : 'ready', shardMapVersion: shardRouter.mapVersion, nodes: nodeCount(), degradedNodes });
  }));

  // Public share links (files lab). No gateway signature: the CDN calls this,
  // and the unguessable token is the credential.
  app.get('/s/:token', ah(async (req, res) => {
    try {
      const { stream, file, maxAgeS } = await openShared(String(req.params['token']));
      res.set({
        'Content-Type': file.content_type,
        'Content-Length': String(file.size_bytes),
        'Content-Disposition': `inline; filename="${file.name.replace(/[^\w.-]/g, '_')}"`,
        'Cache-Control': `public, max-age=${maxAgeS}`,
        ETag: `"${file.etag ?? file.file_id}"`,
        'X-Content-Type-Options': 'nosniff',
      });
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch (err) {
      res.set('Cache-Control', 'no-store');
      throw err;
    }
  }));

  // Everything below needs a valid gateway signature (or REQUIRE_GATEWAY=false).
  app.use(gatewayAuth());

  // ── Accounts ───────────────────────────────────────────────────
  app.get('/accounts', ah(async (req, res) => {
    const owner = identityOf(res)?.userId ?? String(req.query['owner'] ?? '');
    if (!owner) throw badRequest('owner query parameter is required');
    res.json(await listAccountsByOwner(owner, limitParam(req)));
  }));

  app.post('/accounts', ah(async (req, res) => {
    const owner = identityOf(res)?.userId ?? String(req.body?.owner ?? '').trim();
    const currency = String(req.body?.currency ?? 'USD');
    if (!owner || owner.length > 100) throw badRequest('owner is required (max 100 chars)');
    if (!CURRENCY_RE.test(currency)) throw badRequest('currency must be a 3-letter ISO code');
    const account = await createAccount(owner, currency);
    res.set('X-Commit-LSN', await currentLsn(account.node_id)).status(201).json(account);
  }));

  // ?consistency=strong|eventual|ryw (+ min_lsn from a write's X-Commit-LSN) — read-replica lab.
  app.get('/accounts/:accountId', ah(async (req, res) => {
    const accountId = uuidParam(req, 'accountId');
    const consistency = parseConsistency(req.query['consistency']);
    const minLsn = (req.query['min_lsn'] as string | undefined) ?? req.header('x-min-lsn') ?? undefined;
    const { account, plan } = await readAccount(accountId, consistency, minLsn);
    const who = identityOf(res);
    if (who && account['owner'] !== who.userId) throw notFound('Account');
    res.set('X-Read-From', plan.from).set('X-Read-Reason', plan.reason);
    if (plan.replayLsn) res.set('X-Replica-LSN', plan.replayLsn);
    res.json(account);
  }));

  // Cache lab: an "expensive" summary served cache-aside (X-Cache: HIT|MISS|WAITED|BYPASS).
  app.get('/accounts/:accountId/summary', ah(async (req, res) => {
    const accountId = uuidParam(req, 'accountId');
    await assertOwner(res, accountId);
    const { summary, cache } = await getAccountSummary(accountId);
    res.set('X-Cache', cache).json(summary);
  }));

  app.get('/accounts/:accountId/ledger', ah(async (req, res) => {
    const accountId = uuidParam(req, 'accountId');
    await assertOwner(res, accountId);
    res.json(await getLedger(accountId, limitParam(req)));
  }));

  // ── Payments (card top-up into the wallet) ─────────────────────
  app.post('/accounts/:accountId/payments', ah(async (req, res) => {
    const accountId = uuidParam(req, 'accountId');
    await assertOwner(res, accountId);
    const key = req.header('idempotency-key');
    if (!key || !IDEMPOTENCY_KEY_RE.test(key)) {
      throw badRequest('Idempotency-Key header is required (8–100 chars: letters, digits, _ or -)');
    }
    const amountMinor = req.body?.amount_minor;
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > MAX_AMOUNT_MINOR) {
      throw badRequest(`amount_minor must be an integer between 1 and ${MAX_AMOUNT_MINOR}`);
    }
    const currency = String(req.body?.currency ?? '');
    if (!CURRENCY_RE.test(currency)) throw badRequest('currency must be a 3-letter ISO code');

    const crashAfterPsp = config.CHAOS_ENABLED && req.header('x-chaos') === 'crash-after-psp';
    const { payment, replayed } = await createPayment({ accountId, amountMinor, currency, clientKey: key, crashAfterPsp, admitNew: admitNewPayment });

    if (replayed) res.set('Idempotent-Replayed', 'true');
    if (!replayed) await invalidateAccount(accountId);      // after commit: delete, don't update
    // Read token for read-your-writes (best effort: a lost header only means a strong read later).
    await currentLsn(shardRouter.route(accountId).nodeId).then(l => res.set('X-Commit-LSN', l)).catch(() => undefined);
    // 201: final answer now. 202: outcome not known yet (PROCESSING/UNKNOWN) — poll GET.
    const final = payment.status === 'SUCCEEDED' || payment.status === 'FAILED';
    res.status(replayed ? 200 : final ? 201 : 202).json(payment);
  }));

  app.get('/accounts/:accountId/payments', ah(async (req, res) => {
    const accountId = uuidParam(req, 'accountId');
    await assertOwner(res, accountId);
    res.json(await listPayments(accountId, limitParam(req)));
  }));

  app.get('/accounts/:accountId/payments/:paymentId', ah(async (req, res) => {
    const accountId = uuidParam(req, 'accountId');
    await assertOwner(res, accountId);
    res.json(await getPayment(accountId, uuidParam(req, 'paymentId')));
  }));

  // ── Admin / observability ──────────────────────────────────────
  app.get('/admin/shards', ah(async (_req, res) => {
    const counts = await Promise.all(Array.from({ length: nodeCount() }, async (_, nodeId) => {
      const { rows } = await nodePool(nodeId).query<{ shard_id: number; accounts: string; payments: string }>(
        `SELECT a.shard_id, count(DISTINCT a.account_id) AS accounts, count(p.payment_id) AS payments
           FROM live_accounts a LEFT JOIN live_payments p ON p.account_id = a.account_id
          GROUP BY a.shard_id ORDER BY a.shard_id`,
      );
      return { nodeId, logicalShards: rows.map(r => ({ shard: r.shard_id, accounts: Number(r.accounts), payments: Number(r.payments) })) };
    }));
    res.json({ version: shardRouter.mapVersion, map: shardRouter.entries(), nodes: counts });
  }));

  // ── Resharding lab: move one logical shard to another node, live ──
  app.post('/admin/shards/:shard/move', ah(async (req, res) => {
    if (!config.CHAOS_ENABLED) throw new HttpError(403, 'CHAOS_DISABLED', 'Shard moves are a lab feature (CHAOS_ENABLED=false)');
    const shard = Number(req.params['shard']);
    const toNode = Number(req.body?.to_node);
    if (!Number.isInteger(shard) || shard < 0 || shard > 63) throw badRequest('shard must be 0..63');
    if (!Number.isInteger(toNode) || toNode < 0 || toNode >= nodeCount()) throw badRequest(`to_node must be 0..${nodeCount() - 1}`);
    const current = shardRouter.entries().find(e => e.logicalShard === shard);
    if (!current) throw new HttpError(503, 'MAP_NOT_LOADED', 'Shard map not loaded');
    if (current.nodeId === toNode) throw new HttpError(409, 'ALREADY_THERE', `Shard ${shard} is already on node ${toNode}`);
    try {
      const { rows } = await catalog().query(
        'INSERT INTO shard_moves (logical_shard, from_node, to_node) VALUES ($1, $2, $3) RETURNING *',
        [shard, current.nodeId, toNode]);
      res.status(202).json(rows[0]);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'MOVE_IN_PROGRESS', 'Another shard move is still running');
      throw err;
    }
  }));

  // ── Network-fault lab (toxiproxy) ──
  app.get('/admin/chaos/network', ah(async (_req, res) => { res.json(await listLinks()); }));
  app.post('/admin/chaos/network/:link', ah(async (req, res) => {
    if (!config.CHAOS_ENABLED) throw new HttpError(403, 'CHAOS_DISABLED', 'Network faults are a lab feature (CHAOS_ENABLED=false)');
    await applyFault(String(req.params['link']), req.body?.fault, req.body?.latency_ms === undefined ? undefined : Number(req.body.latency_ms));
    res.json(await listLinks());
  }));

  // ── Files lab ──
  const fileOwner = (req: Request, res: Response) => {
    const owner = identityOf(res)?.userId ?? String(req.query['owner'] ?? req.body?.owner ?? '').trim();
    if (!owner) throw badRequest('owner is required');
    return owner;
  };
  app.get('/files', ah(async (req, res) => { res.json(await listFiles(fileOwner(req, res))); }));
  app.post('/files/uploads', ah(async (req, res) => {
    res.status(201).json(await startUpload(fileOwner(req, res), String(req.body?.name ?? ''), Number(req.body?.size_bytes),
      String(req.body?.content_type ?? 'application/octet-stream')));
  }));
  app.get('/files/uploads/:fileId/parts', ah(async (req, res) => {
    res.json(await uploadPlan(fileOwner(req, res), uuidParam(req, 'fileId')));
  }));
  app.post('/files/uploads/:fileId/complete', ah(async (req, res) => {
    res.json(await completeUpload(fileOwner(req, res), uuidParam(req, 'fileId')));
  }));
  app.post('/files/:fileId/shares', ah(async (req, res) => {
    res.status(201).json(await createShare(fileOwner(req, res), uuidParam(req, 'fileId'), Number(req.body?.ttl_s ?? 300)));
  }));
  app.delete('/files/:fileId/shares', ah(async (req, res) => {
    res.json(await revokeShares(fileOwner(req, res), uuidParam(req, 'fileId')));
  }));
  app.delete('/files/:fileId', ah(async (req, res) => {
    await deleteFile(fileOwner(req, res), uuidParam(req, 'fileId'));
    res.status(204).end();
  }));

  app.get('/admin/cache', ah(async (_req, res) => { res.json(await cacheStatus()); }));

  app.put('/admin/cache/settings', ah(async (req, res) => {
    const b = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (b.enabled !== undefined) patch['enabled'] = b.enabled === true;
    if (b.ttl_s !== undefined) {
      if (!Number.isInteger(b.ttl_s) || b.ttl_s < 1 || b.ttl_s > 3600) throw badRequest('ttl_s must be 1..3600');
      patch['ttlS'] = b.ttl_s;
    }
    if (b.protect !== undefined) {
      if (!PROTECT_MODES.includes(b.protect)) throw badRequest(`protect must be one of ${PROTECT_MODES.join(', ')}`);
      patch['protect'] = b.protect;
    }
    if (b.load_cost_ms !== undefined) {
      if (!Number.isInteger(b.load_cost_ms) || b.load_cost_ms < 0 || b.load_cost_ms > 2000) throw badRequest('load_cost_ms must be 0..2000');
      patch['loadCostMs'] = b.load_cost_ms;
    }
    await updateSettings(patch);
    res.json(await cacheStatus());
  }));

  app.post('/admin/cache/reset-stats', ah(async (_req, res) => { await resetCacheStats(); res.json(await cacheStatus()); }));

  // Expire one key now — the setup for a stampede experiment.
  app.delete('/admin/cache/accounts/:accountId', ah(async (req, res) => {
    await dropCachedSummary(uuidParam(req, 'accountId'));
    res.status(204).end();
  }));

  app.get('/admin/replicas', ah(async (_req, res) => {
    res.json(await Promise.all(Array.from({ length: nodeCount() }, (_, n) => replicaStatus(n))));
  }));

  app.post('/admin/replicas/:nodeId/delay', ah(async (req, res) => {
    if (!config.CHAOS_ENABLED) throw new HttpError(403, 'CHAOS_DISABLED', 'Replica delay is a lab feature (CHAOS_ENABLED=false)');
    const nodeId = Number(req.params['nodeId']);
    await setReplicaDelay(nodeId, Number(req.body?.delay_ms));
    res.json(await replicaStatus(nodeId));
  }));

  app.get('/admin/shard-moves', ah(async (_req, res) => {
    const { rows } = await catalog().query('SELECT * FROM shard_moves ORDER BY id DESC LIMIT 10');
    res.json(rows);
  }));

  // Scatter-gather across all nodes — e.g. every payment still unresolved.
  app.get('/admin/payments', ah(async (req, res) => {
    const status = String(req.query['status'] ?? 'UNKNOWN');
    if (!['PROCESSING', 'SUCCEEDED', 'FAILED', 'UNKNOWN'].includes(status)) throw badRequest('invalid status');
    const limit = limitParam(req);
    const perNode = await Promise.all(Array.from({ length: nodeCount() }, (_, nodeId) =>
      nodePool(nodeId).query(
        `SELECT payment_id, account_id, status, amount_minor, attempt, failure_code, updated_at, $2::int AS node_id
           FROM live_payments WHERE status = $1 ORDER BY updated_at DESC LIMIT $3`, [status, nodeId, limit])));
    const merged = perNode.flatMap(r => r.rows)
      .sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at)).slice(0, limit);
    res.json(merged);
  }));

  // Load view (slice 5): this replica's limiter + PSP breaker, and HAProxy's per-replica counters.
  app.get('/admin/load', ah(async (_req, res) => {
    const lb = config.LB_STATS_URL
      ? await fetch(config.LB_STATS_URL, { signal: AbortSignal.timeout(1000) })
        .then(r => r.text()).then(t => parseHaproxyCsv(t)).catch(() => null)
      : null;
    res.json({ replica: os.hostname(), at: new Date().toISOString(), api: overload.snapshot(), psp: pspGuard.snapshot(), lb });
  }));

  app.get('/admin/invariants', ah(async (_req, res) => {
    res.json(await checkInvariants());
  }));

  // Event pipeline view (slice 2): outbox backlog per node → projection → DLQ.
  // The API itself never talks to Redpanda, so payments work while it's down.
  app.get('/admin/pipeline', ah(async (_req, res) => {
    const outbox = await Promise.all(Array.from({ length: nodeCount() }, async (_, nodeId) => {
      const { rows } = await nodePool(nodeId).query<{ backlog: string; oldest_s: string | null }>(
        `SELECT count(*) AS backlog,
                extract(epoch FROM now() - min(created_at))::int AS oldest_s
           FROM outbox WHERE published_at IS NULL`);
      return { nodeId, backlog: Number(rows[0]?.backlog ?? 0), oldestUnpublishedSeconds: rows[0]?.oldest_s == null ? null : Number(rows[0].oldest_s) };
    }));
    const [stats, counters, dead] = await Promise.all([
      catalog().query<{ status: string; currency: string; transitions: string; amount_minor: string }>(
        `SELECT status, currency, sum(transitions) AS transitions, sum(amount_minor) AS amount_minor
           FROM payment_stats GROUP BY status, currency ORDER BY status, currency`),
      catalog().query('SELECT consumer, processed, duplicates, dead_lettered, updated_at FROM consumer_counters'),
      catalog().query(
        `SELECT id, kafka_partition, kafka_offset, event_id, error, left(raw, 200) AS raw, created_at
           FROM dead_letters ORDER BY id DESC LIMIT 5`),
    ]);
    res.json({
      outbox,
      outboxBacklog: outbox.reduce((s, n) => s + n.backlog, 0),
      projection: stats.rows.map(r => ({ ...r, transitions: Number(r.transitions), amount_minor: Number(r.amount_minor) })),
      consumers: counters.rows.map(r => ({ ...r, processed: Number(r.processed), duplicates: Number(r.duplicates), dead_lettered: Number(r.dead_lettered) })),
      recentDeadLetters: dead.rows,
    });
  }));

  // Proxy to the mock PSP's fault switch (so the UI only talks to scale-hub).
  app.get('/admin/psp/mode', ah(async (_req, res) => {
    const r = await fetch(`${config.PSP_URL}/admin/mode`, { signal: AbortSignal.timeout(2000) });
    res.status(r.status).json(await r.json());
  }));
  app.put('/admin/psp/mode', ah(async (req, res) => {
    if (!config.CHAOS_ENABLED) throw new HttpError(403, 'CHAOS_DISABLED', 'Fault injection is disabled (CHAOS_ENABLED=false)');
    const r = await fetch(`${config.PSP_URL}/admin/mode`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req.body ?? {}), signal: AbortSignal.timeout(2000),
    });
    res.status(r.status).json(await r.json());
  }));

  // ── Errors ─────────────────────────────────────────────────────
  app.use((_req, res) => { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }); });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      if (err.status === 503) res.set('Retry-After', String((err.details as { retryAfterS?: number } | undefined)?.retryAfterS ?? 1));
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    if (isConnectionError(err)) {
      // CP choice: when the node that owns this data is unreachable, refuse
      // (fast, retryable) instead of guessing. Other nodes keep working.
      res.set('Retry-After', '2').status(503).json({ error: { code: 'NODE_UNAVAILABLE', message: 'The database node for this data is unreachable; retry shortly' } });
      return;
    }
    if (isShardFrozen(err)) {
      res.set('Retry-After', '1').status(503).json({ error: { code: 'SHARD_MOVING', message: 'This account\'s shard is being moved; retry in a moment' } });
      return;
    }
    if ((err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Body is not valid JSON' } });
      return;
    }
    logger.error('Unhandled error', { error: (err as Error).message, stack: (err as Error).stack });
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Internal error' } });
  });

  return app;
}

export async function runApi(): Promise<void> {
  await shardRouter.load();
  shardRouter.startAutoRefresh();

  const server = buildApp().listen(config.PORT, () => {
    logger.info('scale-hub api listening', { port: config.PORT, nodes: nodeCount(), chaos: config.CHAOS_ENABLED });
  });

  // Longer than the load balancer's idle timeout, so HAProxy (not Node)
  // closes idle keep-alive connections — avoids reusing a just-closed socket.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const shutdown = (signal: string) => {
    if (draining) return;
    // 1. readiness → 503; keep serving while HAProxy's health check notices
    //    (inter 1s × fall 2) and stops sending new requests here.
    draining = true;
    logger.info(`${signal} received — draining for ${config.DRAIN_DELAY_MS} ms`);
    setTimeout(() => process.exit(0), config.DRAIN_DELAY_MS + config.SHUTDOWN_TIMEOUT_MS).unref();
    setTimeout(() => {
      // 2. stop accepting, finish in-flight requests, then close pools.
      server.close(async () => {
        shardRouter.stop();
        await closePools();
        await closeCache();
        logger.info('Shutdown complete');
        process.exit(0);
      });
      server.closeIdleConnections();
    }, config.DRAIN_DELAY_MS).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}
