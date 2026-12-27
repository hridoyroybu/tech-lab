import { api } from '../support/app';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { acidRouter } from '../../src/routes/acid.routes';
import { nPlusOneRouter } from '../../src/routes/n-plus-one.routes';
import { sqlInjectionRouter } from '../../src/routes/sql-injection.routes';

const http = api({ '/acid': acidRouter, '/n-plus-one': nPlusOneRouter, '/sql': sqlInjectionRouter });

describe('ACID lab', () => {
  const transfer = { from: 'alice', to: 'bob', amount: 100 };
  beforeEach(() => http.post('/acid/reset'));

  it('moves money from one account to the other', async () => {
    const { body } = await http.post('/acid/transfer-atomic').send(transfer);
    assert.equal(body.success, true);
    assert.deepEqual(body.accounts, { alice: 900, bob: 600 });
  });

  it('without a transaction, a crash in the middle loses money', async () => {
    const { body } = await http.post('/acid/transfer-naive').send({ ...transfer, simulateFailure: true });
    assert.deepEqual(body.accounts, { alice: 900, bob: 500 });
  });

  it('with a transaction, a crash in the middle changes nothing', async () => {
    const { body } = await http.post('/acid/transfer-atomic').send({ ...transfer, simulateFailure: true });
    assert.deepEqual(body.accounts, { alice: 1000, bob: 500 });
    assert.equal(body.steps.at(-1).step, 'rollback');
  });
});

describe('N+1 lab', () => {
  it('the slow way asks once per post, the fast way always asks twice', async () => {
    const slow = (await http.get('/n-plus-one/naive?count=4')).body;
    const fast = (await http.get('/n-plus-one/optimized?count=4')).body;

    assert.equal(slow.queryCount, 5);
    assert.equal(fast.queryCount, 2);
    assert.deepEqual(slow.posts, fast.posts, 'both give the same answer');
  });

  it('keeps the number of posts between 1 and 12', async () => {
    const posts = async (count: string) => (await http.get(`/n-plus-one/optimized?count=${count}`)).body.posts.length;
    assert.deepEqual([await posts('-3'), await posts('999'), await posts('abc')], [1, 12, 5]);
  });
});

describe('SQL injection lab', () => {
  const search = async (kind: 'vulnerable' | 'safe', searchTerm: string) => (await http.post(`/sql/${kind}`).send({ searchTerm })).body;

  it('both ways find a normal user', async () => {
    for (const kind of ['vulnerable', 'safe'] as const) {
      const body = await search(kind, 'alice');
      assert.deepEqual(body.results.map((r: { username: string }) => r.username), ['alice'], kind);
      assert.equal(body.injected, false, kind);
    }
  });

  it("' OR '1'='1 opens the whole table, but not when the value is sent apart", async () => {
    const attack = "' OR '1'='1";
    assert.equal((await search('vulnerable', attack)).rowCount, 5);
    assert.equal((await search('vulnerable', attack)).injected, true);
    assert.equal((await search('safe', attack)).rowCount, 0);
  });

  it('broken SQL gives a message, and the lab still works afterwards', async () => {
    assert.match((await search('vulnerable', "'")).error, /Query failed/);
    assert.equal((await search('vulnerable', 'bob')).rowCount, 1);
  });
});
