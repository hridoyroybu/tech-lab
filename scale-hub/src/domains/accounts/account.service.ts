import { nodeCount, nodePool } from '../../platform/db';
import { shardRouter } from '../../platform/shard-router';
import { notFound } from '../../lib/errors';
import { uuidv7 } from '../../lib/uuid';

export interface AccountRow {
  account_id: string;
  shard_id: number;
  owner: string;
  currency: string;
  balance_minor: string;
  version: number;
  created_at: Date;
  updated_at: Date;
}

/** The account id is the shard key: generate it, hash it, write it on its node. */
export async function createAccount(owner: string, currency: string): Promise<AccountRow & { node_id: number }> {
  const accountId = uuidv7();
  return shardRouter.tx(accountId, async (c, target) => {
    const { rows } = await c.query<AccountRow>(
      `INSERT INTO accounts (account_id, shard_id, owner, currency) VALUES ($1, $2, $3, $4) RETURNING *`,
      [accountId, target.logicalShard, owner, currency],
    );
    return { ...rows[0]!, node_id: target.nodeId };
  });
}

export async function getAccount(accountId: string) {
  const rows = await shardRouter.query<AccountRow>(accountId, 'SELECT * FROM accounts WHERE account_id = $1', [accountId]);
  if (!rows[0]) throw notFound('Account');
  return { ...rows[0], node_id: shardRouter.route(accountId).nodeId };
}

export async function getLedger(accountId: string, limit: number) {
  return shardRouter.query(accountId,
    `SELECT txn_id, direction, amount_minor, created_at, tableoid::regclass AS partition
       FROM ledger_entries
      WHERE ledger_account = $1 AND created_at > now() - interval '90 days'
      ORDER BY created_at DESC LIMIT $2`,
    [`acct:${accountId}`, limit]);
}

/**
 * "My accounts": owner is not the shard key, so this is a scatter-gather —
 * the same query on every node (in parallel), merged and sorted here.
 */
export async function listAccountsByOwner(owner: string, limit: number) {
  const perNode = await Promise.all(Array.from({ length: nodeCount() }, (_, nodeId) =>
    nodePool(nodeId).query<AccountRow>(
      'SELECT * FROM live_accounts WHERE owner = $1 ORDER BY created_at DESC LIMIT $2', [owner, limit])
      .then(r => r.rows.map(row => ({ ...row, node_id: nodeId })))));
  return perNode.flat().sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, limit);
}
