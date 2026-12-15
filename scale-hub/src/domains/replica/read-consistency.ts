import { Pool } from 'pg';
import { nodePool, replicaPool } from '../../platform/db';
import { shardRouter } from '../../platform/shard-router';
import { badRequest, notFound } from '../../lib/errors';

/**
 * Read-replica lab: where does a read go, and what can it see?
 *
 *   strong    always the primary — sees every committed write
 *   eventual  the replica when there is one — cheap, may be behind
 *   ryw       read-your-writes: the client sends back the X-Commit-LSN it got
 *             from its last write; use the replica only if it has replayed
 *             at least that far, else fall back to the primary
 */
export type Consistency = 'strong' | 'eventual' | 'ryw';
export const CONSISTENCIES: Consistency[] = ['strong', 'eventual', 'ryw'];
const LSN_RE = /^[0-9A-F]{1,8}\/[0-9A-F]{1,8}$/i;

export function parseConsistency(v: unknown): Consistency {
  const c = String(v ?? 'strong');
  if (!CONSISTENCIES.includes(c as Consistency)) throw badRequest('consistency must be strong, eventual or ryw');
  return c as Consistency;
}

/** Commit position on the primary right after a write — the client's "read token". */
export async function currentLsn(nodeId: number): Promise<string> {
  const { rows } = await nodePool(nodeId).query<{ lsn: string }>('SELECT pg_current_wal_lsn()::text AS lsn');
  return rows[0]!.lsn;
}

export interface ReadPlan { pool: Pool; from: 'primary' | 'replica'; reason: string; replayLsn?: string }

export async function planRead(nodeId: number, consistency: Consistency, minLsn?: string): Promise<ReadPlan> {
  const primary = { pool: nodePool(nodeId), from: 'primary' as const };
  if (consistency === 'strong') return { ...primary, reason: 'strong read' };
  const replica = replicaPool(nodeId);
  if (!replica) return { ...primary, reason: `node ${nodeId} has no replica` };
  if (consistency === 'eventual') return { pool: replica, from: 'replica', reason: 'eventual read' };

  if (!minLsn) return { pool: replica, from: 'replica', reason: 'ryw without a token = eventual' };
  if (!LSN_RE.test(minLsn)) throw badRequest('min_lsn must look like 0/16B3748');
  try {
    const { rows } = await replica.query<{ caught_up: boolean; replay: string }>(
      `SELECT pg_last_wal_replay_lsn() >= $1::pg_lsn AS caught_up, pg_last_wal_replay_lsn()::text AS replay`, [minLsn]);
    const r = rows[0]!;
    return r.caught_up
      ? { pool: replica, from: 'replica', reason: 'replica has replayed your write', replayLsn: r.replay }
      : { ...primary, reason: 'replica is behind your write -> primary', replayLsn: r.replay };
  } catch {
    return { ...primary, reason: 'replica unreachable -> primary' };
  }
}

export async function readAccount(accountId: string, consistency: Consistency, minLsn?: string) {
  const { nodeId } = shardRouter.route(accountId);
  const plan = await planRead(nodeId, consistency, minLsn);
  let rows: Record<string, unknown>[];
  try {
    rows = (await plan.pool.query('SELECT * FROM accounts WHERE account_id = $1', [accountId])).rows;
  } catch (err) {
    if (plan.from === 'primary') throw err;
    // Replica down → degrade to the primary rather than failing the read.
    rows = (await nodePool(nodeId).query('SELECT * FROM accounts WHERE account_id = $1', [accountId])).rows;
    plan.from = 'primary';
    plan.reason = 'replica query failed -> primary';
  }
  if (!rows[0]) throw notFound('Account');
  return { account: { ...rows[0], node_id: nodeId } as Record<string, unknown> & { owner: string; node_id: number }, plan };
}

/** Replication status of one node: primary's view + replica's view. */
export async function replicaStatus(nodeId: number) {
  const replica = replicaPool(nodeId);
  if (!replica) return { nodeId, configured: false };
  const [p, r] = await Promise.allSettled([
    nodePool(nodeId).query(
      `SELECT pg_current_wal_lsn()::text AS primary_lsn,
              (SELECT json_build_object('state', state, 'replay_lsn', replay_lsn::text,
                      'lag_bytes', pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn),
                      'replay_lag_ms', (extract(epoch FROM replay_lag) * 1000)::int)
                 FROM pg_stat_replication LIMIT 1) AS stream`),
    replica.query(
      `SELECT pg_is_in_recovery() AS in_recovery, pg_last_wal_replay_lsn()::text AS replay_lsn,
              current_setting('recovery_min_apply_delay') AS apply_delay,
              (extract(epoch FROM now() - pg_last_xact_replay_timestamp()) * 1000)::int AS since_last_replay_ms`),
  ]);
  return {
    nodeId,
    configured: true,
    primary: p.status === 'fulfilled' ? p.value.rows[0] : { error: (p.reason as Error).message },
    replica: r.status === 'fulfilled' ? r.value.rows[0] : { error: (r.reason as Error).message },
  };
}

/** Lab knob: make the replica apply WAL late (simulates replication lag). */
export async function setReplicaDelay(nodeId: number, ms: number): Promise<void> {
  const replica = replicaPool(nodeId);
  if (!replica) throw badRequest(`node ${nodeId} has no replica`);
  if (!Number.isInteger(ms) || ms < 0 || ms > 60_000) throw badRequest('delay_ms must be 0..60000');
  await replica.query(`ALTER SYSTEM SET recovery_min_apply_delay = '${ms}ms'`);
  await replica.query('SELECT pg_reload_conf()');
}
