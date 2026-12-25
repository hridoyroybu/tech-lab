import { Pool } from 'pg';
import { catalog, nodePool, withTx } from '../../platform/db';
import { logger } from '../../lib/logger';

/**
 * Live move of one logical shard from node A to node B (resharding lab).
 *
 *   1. COPYING   B gets the shard as INCOMING; bulk-copy its rows A → B while
 *                A keeps serving reads and writes normally.
 *   2. FROZEN    A refuses writes for the shard (SH002 → API 503 + Retry-After).
 *                Wait until transactions that started before the freeze end,
 *                then copy again (catches every change made during step 1)
 *                and verify counts + money totals match on both nodes.
 *   3. SWITCHED  B → ACTIVE, catalog map → B (version+1, NOTIFY so every API
 *                process reloads at once), A drops ownership (a stale writer
 *                now gets SH001 → reloads → retries on B).
 *   4. DONE      after a short grace period, delete the old rows on A.
 *
 * Writes are refused only during step 2 (usually tens of milliseconds).
 * Clients retry with the same Idempotency-Key, so nothing is lost or doubled.
 */

interface TableSpec { name: string; pk: string[] }
// Parent before child for inserts; reversed for deletes.
const TABLES: TableSpec[] = [
  { name: 'accounts', pk: ['account_id'] },
  { name: 'payments', pk: ['payment_id'] },
  { name: 'payment_events', pk: ['event_id', 'created_at'] },
  { name: 'ledger_entries', pk: ['entry_id', 'created_at'] },
];
const BATCH = 500;
const BARRIER_TIMEOUT_MS = 15_000;
const CLEANUP_GRACE_MS = 3_000;

export interface MoveRow {
  id: string;
  logical_shard: number;
  from_node: number;
  to_node: number;
  status: string;
}

const ACTIVE_STATUSES = ['REQUESTED', 'COPYING', 'FROZEN', 'SWITCHED'];

export async function activeMove(): Promise<MoveRow | null> {
  const { rows } = await catalog().query<MoveRow>(
    'SELECT * FROM shard_moves WHERE status = ANY($1) ORDER BY id LIMIT 1', [ACTIVE_STATUSES]);
  return rows[0] ?? null;
}

async function setStatus(id: string, status: string, extra: { detail?: object; error?: string; frozenMs?: number } = {}) {
  await catalog().query(
    `UPDATE shard_moves SET status = $2, updated_at = now(),
        detail = detail || $3::jsonb, error = COALESCE($4, error), frozen_ms = COALESCE($5, frozen_ms),
        finished_at = CASE WHEN $2 IN ('DONE', 'FAILED') THEN now() ELSE finished_at END
      WHERE id = $1`,
    [id, status, JSON.stringify(extra.detail ?? {}), extra.error ?? null, extra.frozenMs ?? null]);
}

async function setMapState(shard: number, state: 'ACTIVE' | 'MIGRATING') {
  await withTx(catalog(), async c => {
    await c.query('UPDATE shard_map SET state = $2, updated_at = now() WHERE logical_shard = $1', [shard, state]);
    await c.query('NOTIFY shard_map_changed');
  });
}

/** Upserts every row of one logical shard from `src` into `dst` (keyset pages). */
export async function copyShardRows(src: Pool, dst: Pool, shard: number): Promise<Record<string, number>> {
  const copied: Record<string, number> = {};
  for (const t of TABLES) {
    let n = 0;
    let after: unknown[] | null = null;
    for (;;) {
      const pkList = t.pk.join(', ');
      const cond = after ? `AND (${pkList}) > (${t.pk.map((_, i) => `$${i + 2}`).join(', ')})` : '';
      const { rows, fields } = await src.query(
        `SELECT * FROM ${t.name} WHERE shard_id = $1 ${cond} ORDER BY ${pkList} LIMIT ${BATCH}`,
        [shard, ...(after ?? [])]);
      if (rows.length === 0) break;
      const cols = fields.map(f => f.name);
      const values: unknown[] = [];
      const tuples = rows.map((r, i) => {
        cols.forEach(c => values.push((r as Record<string, unknown>)[c]));
        return `(${cols.map((_, j) => `$${i * cols.length + j + 1}`).join(', ')})`;
      });
      const updates = cols.filter(c => !t.pk.includes(c)).map(c => `${c} = EXCLUDED.${c}`).join(', ');
      await withTx(dst, async c => {
        await c.query("SET LOCAL scale.copier = 'on'");
        await c.query(
          `INSERT INTO ${t.name} (${cols.join(', ')}) VALUES ${tuples.join(', ')}
           ON CONFLICT (${pkList}) DO UPDATE SET ${updates}`, values);
      });
      n += rows.length;
      const last = rows[rows.length - 1] as Record<string, unknown>;
      after = t.pk.map(k => last[k]);
      if (rows.length < BATCH) break;
    }
    copied[t.name] = n;
  }
  return copied;
}

/** Row counts + money totals of one shard on one node, for the verify step. */
export async function shardFingerprint(pool: Pool, shard: number) {
  const { rows } = await pool.query<Record<string, string>>(
    `SELECT
       (SELECT count(*) FROM accounts WHERE shard_id = $1)                      AS accounts,
       (SELECT COALESCE(sum(balance_minor), 0) FROM accounts WHERE shard_id = $1) AS balances,
       (SELECT count(*) FROM payments WHERE shard_id = $1)                      AS payments,
       (SELECT count(*) FROM payments WHERE shard_id = $1 AND status = 'SUCCEEDED') AS succeeded,
       (SELECT count(*) FROM payment_events WHERE shard_id = $1)                AS events,
       (SELECT count(*) FROM ledger_entries WHERE shard_id = $1)                AS ledger_rows,
       (SELECT COALESCE(sum(amount_minor), 0) FROM ledger_entries WHERE shard_id = $1) AS ledger_sum`,
    [shard]);
  return Object.fromEntries(Object.entries(rows[0] ?? {}).map(([k, v]) => [k, Number(v)]));
}

/** Waits until every transaction that began before `since` on this node has finished. */
async function waitForOlderTransactions(pool: Pool, since: Date): Promise<void> {
  const deadline = Date.now() + BARRIER_TIMEOUT_MS;
  for (;;) {
    const { rows } = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()
          AND backend_type = 'client backend' AND xact_start IS NOT NULL AND xact_start < $1`, [since]);
    if (Number(rows[0]?.n) === 0) return;
    if (Date.now() > deadline) throw new Error('transactions older than the freeze did not finish in time');
    await new Promise(r => setTimeout(r, 25));
  }
}

async function deleteShardRows(pool: Pool, shard: number) {
  for (const t of [...TABLES].reverse()) await pool.query(`DELETE FROM ${t.name} WHERE shard_id = $1`, [shard]);
}

export async function runMove(move: MoveRow): Promise<void> {
  const { id, logical_shard: shard, from_node: from, to_node: to } = move;
  const src = nodePool(from);
  const dst = nodePool(to);
  let frozen = false;
  let switched = false;
  const log = (msg: string, meta: object = {}) => logger.info(`Shard move #${id}: ${msg}`, { shard, from, to, ...meta });

  try {
    // 1. COPYING
    await setStatus(id, 'COPYING');
    await setMapState(shard, 'MIGRATING');
    await dst.query(
      `INSERT INTO owned_shards (logical_shard, state) VALUES ($1, 'INCOMING')
       ON CONFLICT (logical_shard) DO UPDATE SET state = 'INCOMING'`, [shard]);
    const t0 = Date.now();
    const pass1 = await copyShardRows(src, dst, shard);
    log('bulk copy done', { pass1, ms: Date.now() - t0 });
    await setStatus(id, 'COPYING', { detail: { pass1, bulkCopyMs: Date.now() - t0 } });

    // 2. FROZEN
    const { rows } = await src.query<{ at: Date }>(
      `UPDATE owned_shards SET state = 'FROZEN' WHERE logical_shard = $1 RETURNING now() AS at`, [shard]);
    if (!rows[0]) throw new Error(`node ${from} does not own shard ${shard}`);
    frozen = true;
    const frozenAt = Date.now();
    await setStatus(id, 'FROZEN');
    await waitForOlderTransactions(src, rows[0].at);
    const pass2 = await copyShardRows(src, dst, shard);
    const [a, b] = await Promise.all([shardFingerprint(src, shard), shardFingerprint(dst, shard)]);
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      throw new Error(`verify failed: source ${JSON.stringify(a)} != target ${JSON.stringify(b)}`);
    }

    // 3. SWITCH: target live first, then the map (+NOTIFY), then the source lets go.
    await dst.query(`UPDATE owned_shards SET state = 'ACTIVE' WHERE logical_shard = $1`, [shard]);
    await withTx(catalog(), async c => {
      await c.query(
        `UPDATE shard_map SET node_id = $2, state = 'ACTIVE', updated_at = now(),
                version = (SELECT max(version) + 1 FROM shard_map)
          WHERE logical_shard = $1`, [shard, to]);
      await c.query('NOTIFY shard_map_changed');
    });
    await src.query('DELETE FROM owned_shards WHERE logical_shard = $1', [shard]);
    switched = true;
    const frozenMs = Date.now() - frozenAt;
    await setStatus(id, 'SWITCHED', { detail: { pass2, verified: b }, frozenMs });
    log('switched', { frozenMs, verified: b });

    // 4. Clean up the old copy once in-flight readers with an old map are done.
    await new Promise(r => setTimeout(r, CLEANUP_GRACE_MS));
    await deleteShardRows(src, shard);
    await setStatus(id, 'DONE');
    log('done');
  } catch (err) {
    const message = (err as Error).message;
    logger.error(`Shard move #${id} failed`, { shard, error: message, switched });
    if (switched) {
      // Data is already served from the target; only the old copy may be left (not counted anywhere).
      await setStatus(id, 'DONE', { detail: { cleanupError: message } }).catch(() => undefined);
      return;
    }
    await rollback(move, frozen).catch(e => logger.error('Shard move rollback failed', { error: (e as Error).message }));
    await setStatus(id, 'FAILED', { error: message }).catch(() => undefined);
  }
}

/** Undo a move that didn't reach SWITCHED: source serves again, target copy removed. */
async function rollback(move: MoveRow, _frozen: boolean): Promise<void> {
  const { logical_shard: shard, from_node: from, to_node: to } = move;
  await nodePool(from).query(
    `INSERT INTO owned_shards (logical_shard, state) VALUES ($1, 'ACTIVE')
     ON CONFLICT (logical_shard) DO UPDATE SET state = 'ACTIVE'`, [shard]);
  await nodePool(to).query(`DELETE FROM owned_shards WHERE logical_shard = $1 AND state = 'INCOMING'`, [shard]);
  await deleteShardRows(nodePool(to), shard);
  await setMapState(shard, 'ACTIVE');
}

/**
 * Called by the reconciler when it becomes leader: a previous leader may have
 * died mid-move. Before the switch → roll back; after → finish the cleanup.
 */
export async function recoverInterruptedMove(): Promise<void> {
  const m = await activeMove();
  if (!m || m.status === 'REQUESTED') return;
  logger.warn(`Recovering interrupted shard move #${m.id}`, { status: m.status });
  if (m.status === 'SWITCHED') {
    await deleteShardRows(nodePool(m.from_node), m.logical_shard);
    await setStatus(m.id, 'DONE', { detail: { recovered: true } });
  } else {
    await rollback(m, m.status === 'FROZEN');
    await setStatus(m.id, 'FAILED', { error: `interrupted during ${m.status}; rolled back` });
  }
}

/** Claims the next requested move (reconciler leader only). */
export async function claimRequestedMove(): Promise<MoveRow | null> {
  const { rows } = await catalog().query<MoveRow>(
    `SELECT * FROM shard_moves WHERE status = 'REQUESTED' ORDER BY id LIMIT 1`);
  return rows[0] ?? null;
}
