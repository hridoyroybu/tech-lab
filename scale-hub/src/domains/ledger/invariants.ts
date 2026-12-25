import { config } from '../../config';
import { catalog, nodeCount, nodePool } from '../../platform/db';

/**
 * Correctness checks that must hold at any moment, per shard node.
 * All counts except the totals must be 0. Used by the reconciler (logs)
 * and GET /admin/invariants (UI, drills).
 */
const NODE_CHECKS_SQL = `
SELECT
  (SELECT count(*) FROM (
     SELECT txn_id FROM live_ledger_entries GROUP BY txn_id
     HAVING sum(CASE direction WHEN 'D' THEN amount_minor ELSE -amount_minor END) <> 0) t)  AS unbalanced_txns,
  (SELECT count(*) FROM (
     SELECT txn_id FROM live_ledger_entries GROUP BY txn_id HAVING count(*) <> 2) t)            AS txns_posted_more_than_once,
  (SELECT count(*) FROM live_accounts a
    WHERE a.balance_minor <> COALESCE((
      SELECT sum(CASE direction WHEN 'C' THEN amount_minor ELSE -amount_minor END)
        FROM live_ledger_entries l WHERE l.ledger_account = 'acct:' || a.account_id::text), 0))  AS balance_mismatches,
  (SELECT count(*) FROM live_payments p WHERE p.status = 'SUCCEEDED'
      AND NOT EXISTS (SELECT 1 FROM live_ledger_entries l WHERE l.txn_id = p.payment_id))       AS succeeded_without_ledger,
  (SELECT count(*) FROM live_payments p WHERE p.status <> 'SUCCEEDED'
      AND EXISTS (SELECT 1 FROM live_ledger_entries l WHERE l.txn_id = p.payment_id))           AS ledger_without_success,
  (SELECT count(*) FROM live_payments
    WHERE status IN ('PROCESSING', 'UNKNOWN') AND updated_at < now() - interval '60 seconds') AS stuck_payments,
  (SELECT count(*) FROM live_payments WHERE status IN ('PROCESSING', 'UNKNOWN'))                 AS unresolved_payments,
  (SELECT count(*) FROM live_payments WHERE status = 'SUCCEEDED')                                AS succeeded_count,
  (SELECT COALESCE(sum(amount_minor), 0) FROM live_payments WHERE status = 'SUCCEEDED')          AS succeeded_sum,
  (SELECT count(*) FROM outbox WHERE published_at IS NULL)                                  AS outbox_backlog
`;

const MUST_BE_ZERO = [
  'unbalanced_txns', 'txns_posted_more_than_once', 'balance_mismatches',
  'succeeded_without_ledger', 'ledger_without_success', 'stuck_payments',
] as const;

export async function checkInvariants() {
  const nodes = await Promise.all(
    Array.from({ length: nodeCount() }, async (_, nodeId) => {
      const { rows } = await nodePool(nodeId).query(NODE_CHECKS_SQL);
      const r = Object.fromEntries(Object.entries(rows[0] as Record<string, string>).map(([k, v]) => [k, Number(v)]));
      return { nodeId, ...r } as Record<string, number> & { nodeId: number };
    }),
  );
  const violations = nodes.flatMap(n => MUST_BE_ZERO.filter(k => n[k] !== 0).map(k => `node${n.nodeId}.${k}=${n[k]}`));

  // Cross-system check: what the PSP charged vs what we credited.
  type PspStats = { succeeded_count: number; succeeded_sum: number; started_at: string };
  const psp: PspStats | null = await fetch(`${config.PSP_URL}/admin/stats`, { signal: AbortSignal.timeout(1500) })
    .then(res => (res.ok ? (res.json() as Promise<PspStats>) : null))
    .catch(() => null); // PSP down: report without it
  const credited = {
    count: nodes.reduce((s, n) => s + (n['succeeded_count'] ?? 0), 0),
    sum: nodes.reduce((s, n) => s + (n['succeeded_sum'] ?? 0), 0),
  };
  const unresolved = nodes.reduce((s, n) => s + (n['unresolved_payments'] ?? 0), 0);

  // While a shard is mid-move its rows briefly exist on two nodes, so
  // cross-node totals aren't comparable; per-node checks still are.
  const moving = await catalog().query(
    `SELECT 1 FROM shard_moves WHERE status IN ('REQUESTED', 'COPYING', 'FROZEN', 'SWITCHED') LIMIT 1`)
    .then(r => (r.rowCount ?? 0) > 0).catch(() => false);
  let creditedSincePspStart: { count: number; sum: number } | null = null;
  if (psp && !moving) {
    const parts = await Promise.all(Array.from({ length: nodeCount() }, async (_, nodeId) => {
      const { rows } = await nodePool(nodeId).query<{ n: string; s: string }>(
        `SELECT count(*) AS n, COALESCE(sum(amount_minor), 0) AS s
           FROM live_payments WHERE status = 'SUCCEEDED' AND created_at >= $1`, [psp.started_at]);
      return { count: Number(rows[0]?.n ?? 0), sum: Number(rows[0]?.s ?? 0) };
    }));
    creditedSincePspStart = parts.reduce((a, b) => ({ count: a.count + b.count, sum: a.sum + b.sum }), { count: 0, sum: 0 });
  }

  return {
    ok: violations.length === 0,
    violations,
    nodes,
    credited,
    psp,
    creditedSincePspStart,
    moveInProgress: moving,
    // The mock PSP keeps charges in memory, so compare only payments created
    // since it last started. Null while something is still in flight.
    pspMatchesCredited: psp && creditedSincePspStart && unresolved === 0
      ? psp.succeeded_count === creditedSincePspStart.count && psp.succeeded_sum === creditedSincePspStart.sum
      : null,
  };
}
