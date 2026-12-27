import { api } from '../support/app';
import { requireStack } from '../../../test-support/stack';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { indexingLabPool } from '../../src/lib/indexing-lab-pool';
import { indexingRouter } from '../../src/routes/indexing-real.routes';

const http = api({ '/indexing': indexingRouter });

describe('indexing lab, with 100,000 real rows', () => {
  before(requireStack);
  after(() => indexingLabPool.end());

  it('creates its own data the first time it is used', async () => {
    const { body } = await http.get('/indexing/stats');
    assert.deepEqual([body.totalRows, body.uniqueCustomers, body.avgOrdersPerCustomer], [100_000, 10_000, 10]);
  });

  it('PostgreSQL uses the index only on the table that has one', async () => {
    const { scan, index } = (await http.get('/indexing/compare?customerId=42')).body;

    assert.match(scan.planNode, /Seq Scan/);
    assert.equal(index.indexName, 'idx_indexing_lab_orders_customer_id');
    assert.equal(scan.rowsReturned, index.rowsReturned);
    assert.ok(index.rowsExamined < scan.rowsExamined / 100);
  });

  it('both tables give the same orders', async () => {
    const orders = async (way: string) => (await http.get(`/indexing/${way}?customerId=7`)).body.sample;
    assert.deepEqual(await orders('scan'), await orders('index'));
  });
});
