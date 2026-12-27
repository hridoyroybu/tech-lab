import { TestScale } from '../support/test-scale';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { claimRequestedMove, runMove } from '../../src/domains/sharding/shard-move';
import { nodePool } from '../../src/platform/db';
import { logicalShardFor, shardRouter } from '../../src/platform/shard-router';

describe('data on two database servers', () => {
  let scale: TestScale;
  before(async () => { scale = await TestScale.start(); });
  after(() => scale.stop());

  const nodesWith = async (account: string) => {
    const counts = await Promise.all([0, 1].map(node => nodePool(node).query('SELECT 1 FROM accounts WHERE account_id = $1', [account])));
    return counts.flatMap((r, node) => (r.rowCount ? [node] : []));
  };

  it('accounts are spread over both, and a user sees all of theirs', async () => {
    const user = scale.user();
    const accounts = await Promise.all(Array.from({ length: 20 }, () => user.openAccount()));

    const nodes = await Promise.all(accounts.map(nodesWith));

    assert.deepEqual([...new Set(nodes.flat())].sort(), [0, 1]);
    assert.ok(nodes.every(n => n.length === 1), 'every account lives in exactly one place');
    const listed = (await user.get('/accounts')).body;
    assert.deepEqual((listed.accounts ?? listed).map((a: any) => a.account_id).sort(), [...accounts].sort());
  });

  it('a shard can move to the other server without losing anything', async () => {
    const user = scale.user();
    const account = await user.openAccount();
    await user.pay(account, 800);
    const shard = logicalShardFor(account);
    const [from] = await nodesWith(account);
    const to = 1 - from!;

    assert.equal((await user.post(`/admin/shards/${shard}/move`, { to_node: to })).status, 202);
    assert.equal((await user.post(`/admin/shards/${shard}/move`, { to_node: to })).body.error.code, 'MOVE_IN_PROGRESS');
    await runMove((await claimRequestedMove())!);
    await shardRouter.load();

    assert.deepEqual(await nodesWith(account), [to]);
    assert.equal(await user.balance(account), 800);
    assert.equal((await user.pay(account, 200)).status, 201);
    assert.equal(await user.balance(account), 1000);
    await scale.assertBooksAreRight();
  });
});
