import { Client } from 'pg';
import { config } from '../config';
import { nodeCount, nodePool, closePools } from '../platform/db';
import { shardRouter } from '../platform/shard-router';
import { logger } from '../lib/logger';
import { chargePsp, lookupPsp } from '../domains/payments/psp-client';
import { applyOutcome, PaymentRow, transition } from '../domains/payments/payment.service';
import { checkInvariants } from '../domains/ledger/invariants';
import { claimRequestedMove, recoverInterruptedMove, runMove } from '../domains/sharding/shard-move';

const LEADER_LOCK = 72_420_001;
const INVARIANT_EVERY_N_CYCLES = 12;      // ~1 min at the default 5 s interval
const PARTITIONS_EVERY_N_CYCLES = 720;    // ~1 h

/**
 * Reconciler role — the safety net for "payment cut off in the middle".
 *
 * Finds payments stuck in PROCESSING/UNKNOWN (API crashed, PSP timed out,
 * network dropped) and resolves each one by asking the PSP using the
 * payment's fixed PSP idempotency key:
 *   - PSP says succeeded → SUCCEEDED (+ ledger credit, exactly once)
 *   - PSP says declined  → FAILED
 *   - PSP never saw it   → re-send the charge with the SAME key (safe: the
 *                          PSP dedupes on it), up to RECONCILE_MAX_ATTEMPTS
 *   - PSP unreachable    → leave it, try next cycle
 *
 * One active reconciler: a session-level Postgres advisory lock on the
 * catalog acts as the leader lock. If the leader dies, its connection drops,
 * the lock is released, and a standby takes over.
 */
export async function runReconciler(): Promise<void> {
  await shardRouter.load();
  shardRouter.startAutoRefresh();

  const leaderConn = new Client({ connectionString: config.CATALOG_URL, application_name: 'scale-hub:reconciler-leader' });
  await leaderConn.connect();

  let stopping = false;
  let cycle = 0;
  let isLeader = false;
  let moving: Promise<void> | null = null;

  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received — reconciler stopping`);
    setTimeout(() => process.exit(0), config.SHUTDOWN_TIMEOUT_MS).unref();
  };
  process.once('SIGTERM', () => void stop('SIGTERM'));
  process.once('SIGINT', () => void stop('SIGINT'));

  while (!stopping) {
    try {
      if (!isLeader) {
        const { rows } = await leaderConn.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LEADER_LOCK]);
        isLeader = rows[0]?.ok === true;
        if (isLeader) {
          logger.info('Reconciler is leader');
          await recoverInterruptedMove().catch(err => logger.error('Move recovery failed', { error: (err as Error).message }));
        }
      }
      if (isLeader) {
        // Shard moves run in the background so payments keep being reconciled.
        if (!moving) {
          const move = await claimRequestedMove();
          if (move) {
            moving = runMove(move).finally(() => { moving = null; });
          }
        }
        await reconcileOnce();
        if (cycle % PARTITIONS_EVERY_N_CYCLES === 0) await maintainPartitions();
        if (cycle % INVARIANT_EVERY_N_CYCLES === 0) {
          const inv = await checkInvariants();
          if (inv.ok) logger.info('Invariants OK', { credited: inv.credited, pspMatchesCredited: inv.pspMatchesCredited });
          else logger.error('INVARIANT VIOLATION', { violations: inv.violations });
        }
        cycle++;
      }
    } catch (err) {
      logger.error('Reconciler cycle failed', { error: (err as Error).message });
    }
    await sleep(config.RECONCILE_INTERVAL_MS);
  }

  shardRouter.stop();
  await leaderConn.end().catch(() => undefined);
  await closePools();
  logger.info('Reconciler stopped');
  process.exit(0);
}

/** One pass over every node (scatter), resolving each stuck payment. */
export async function reconcileOnce(): Promise<{ examined: number; resolved: number }> {
  let examined = 0;
  let resolved = 0;
  for (let nodeId = 0; nodeId < nodeCount(); nodeId++) {
    const { rows } = await nodePool(nodeId).query<PaymentRow>(
      `SELECT * FROM live_payments
        WHERE status IN ('PROCESSING', 'UNKNOWN')
          AND updated_at < now() - make_interval(secs => $1::double precision / 1000)
        ORDER BY updated_at LIMIT 50`,
      [config.RECONCILE_GRACE_MS],
    );
    for (const p of rows) {
      examined++;
      if (await resolve(p)) resolved++;
    }
  }
  if (examined > 0) logger.info('Reconcile pass', { examined, resolved });
  return { examined, resolved };
}

async function resolve(p: PaymentRow): Promise<boolean> {
  const found = await lookupPsp(p.psp_key);

  if (found.kind === 'succeeded' || found.kind === 'declined') {
    const r = await applyOutcome(p, found, 'reconciler');
    if (r.changed) logger.info('Payment resolved from PSP record', { paymentId: p.payment_id, status: r.payment.status });
    return r.changed;
  }

  if (found.kind === 'unknown') {
    logger.warn('PSP lookup inconclusive; will retry', { paymentId: p.payment_id, reason: found.reason });
    return false;
  }

  // not_found: the PSP never processed this key. Re-sending with the same key is safe.
  if (p.attempt >= config.RECONCILE_MAX_ATTEMPTS) {
    const r = await transition(p.account_id, p.payment_id, 'FAILED', {
      reason: `reconciler: PSP has no record after ${p.attempt} attempts`, failureCode: 'PSP_NO_RECORD',
    });
    return r.changed;
  }
  const bumped = await shardRouter.query<PaymentRow>(p.account_id,
    `UPDATE payments SET attempt = attempt + 1, updated_at = now()
      WHERE payment_id = $1 AND attempt = $2 AND status IN ('PROCESSING', 'UNKNOWN')
      RETURNING *`,
    [p.payment_id, p.attempt]);
  if (!bumped[0]) return false; // someone else moved it meanwhile
  logger.info('Re-sending charge with the same PSP key', { paymentId: p.payment_id, attempt: bumped[0].attempt });
  const outcome = await chargePsp(p.psp_key, Number(p.amount_minor), p.currency);
  const r = await applyOutcome(p, outcome, `reconciler retry #${bumped[0].attempt}`);
  return r.changed && r.payment.status !== 'UNKNOWN';
}

async function maintainPartitions(): Promise<void> {
  for (let nodeId = 0; nodeId < nodeCount(); nodeId++) {
    const { rows } = await nodePool(nodeId).query<{ a: number; b: number }>(
      `SELECT ensure_monthly_partitions('ledger_entries', 3) AS a, ensure_monthly_partitions('payment_events', 3) AS b`,
    );
    const created = (rows[0]?.a ?? 0) + (rows[0]?.b ?? 0);
    if (created > 0) logger.info('Created future partitions', { nodeId, created });
  }
}

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}
