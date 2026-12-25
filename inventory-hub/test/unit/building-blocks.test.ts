// Small technical parts: paging, shard routing, sample data, the gateway signature.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { signaturesMatch, signGatewayRequest } from '../../src/common/gateway-signature';
import { Money } from '../../src/common/money';
import { Cursor, mergeNewest } from '../../src/common/paging';
import type { DatabaseService } from '../../src/database/database.service';
import type { Region } from '../../src/database/entities';
import { ShardRouter } from '../../src/database/shard-router';
import { SampleGenerator, type SampleOrder } from '../../src/samples/sample-generator';

const REGIONS = [['DHK', 'Dhaka', 0], ['SYL', 'Sylhet', 0], ['CTG', 'Chattogram', 1], ['KHL', 'Khulna', 1]]
  .map(([regionId, name, shardId]) => ({ regionId, name, shardId }) as Region);

describe('Money', () => {
  it('turns dollars into whole cents without rounding mistakes', () => {
    assert.equal(Money.toCents(0.1 + 0.2), 30);
    assert.equal(Money.toCents(19.99), 1999);
    assert.equal(Money.toDollars(1999), 19.99);
  });
});

describe('paging', () => {
  const row = (id: string, second: number) => ({ id, createdAt: new Date(second * 1000) });

  it('a cursor survives being sent to the browser and back', () => {
    const cursor = Cursor.parse(new Cursor(new Date(5000), 'DHK-ORD-1').toString())!;
    assert.deepEqual([cursor.createdAt.getTime(), cursor.id], [5000, 'DHK-ORD-1']);
    assert.equal(Cursor.parse(''), undefined);
    assert.throws(() => Cursor.parse('rubbish'), /Invalid page cursor/);
  });
  it('merges the shards: newest first, equal times by id', () => {
    const { items, nextCursor } = mergeNewest([[row('D2', 9), row('D1', 5)], [row('C2', 9), row('C1', 7)]], 3, r => r.id);
    assert.deepEqual(items.map(i => i.id), ['D2', 'C2', 'C1']);
    assert.equal(Cursor.parse(nextCursor)!.id, 'C1');
  });
  it('the last page has no next page', () => {
    assert.equal(mergeNewest([[row('A', 1)]], 1, r => r.id).nextCursor, null);
  });
});

describe('ShardRouter', () => {
  const fakeDatabases = (answers: (() => Region[])[]) => ({
    calls: 0,
    async catalog() { const answer = answers[this.calls++]!; return { getRepository: () => ({ find: async () => answer() }) }; },
  });
  const router = (db: object) => new ShardRouter(db as unknown as DatabaseService);

  it('reads the shard from the id, and asks the catalog only once', async () => {
    const db = fakeDatabases([() => REGIONS]);
    const r = router(db);
    assert.equal(await r.shardOfId('CTG-ORD-1042'), 1);
    assert.equal(await r.shardOfId('dhk-main'), 0);
    assert.equal(db.calls, 1);
  });
  it('refuses unknown regions', async () => {
    const r = router(fakeDatabases([() => REGIONS]));
    await assert.rejects(r.shardOfId('XXX-ORD-1'));
    await assert.rejects(r.shardOfRegion('XXX'), /Unknown region/);
  });
  it('does not remember a failure', async () => {
    const r = router(fakeDatabases([() => { throw new Error('down'); }, () => REGIONS]));
    await assert.rejects(r.all(), /down/);
    assert.equal((await r.all()).length, 4);
  });
});

describe('SampleGenerator', () => {
  const generate = () => { const g = new SampleGenerator(1000, REGIONS, new Date('2026-06-01T12:00:00Z')); return { g, orders: [...g.orders()] as SampleOrder[] }; };
  const { g, orders } = generate();

  it('gives the same company every time', () => {
    assert.deepEqual(generate().orders.slice(0, 20), orders.slice(0, 20));
  });
  it('gives every order a unique id in the shard of its region', () => {
    assert.equal(new Set(orders.map(o => o.orderId)).size, 1000);
    for (const o of orders) {
      assert.ok(o.orderId.startsWith(`${o.regionId}-ORD-`));
      assert.equal(o.shardId, REGIONS.find(r => r.regionId === o.regionId)!.shardId);
    }
  });
  it('has every useful status, and stock that covers all reservations', () => {
    const statuses = new Set(orders.map(o => o.status));
    for (const s of ['pending', 'backordered', 'allocated', 'shipped', 'cancelled'] as const) assert.ok(statuses.has(s), s);
    for (const s of g.stock()) assert.ok(s.onHand >= s.reserved, `${s.storage.storageId} ${s.sku}`);
  });
});

describe('gateway signature', () => {
  const input = { timestamp: 't', requestId: 'r', method: 'get', pathWithQuery: '/orders?q=a', userId: 'u', email: 'a@inventory.test', role: '', contentLength: '' };
  const signature = signGatewayRequest('secret', input);

  it('accepts the same request', () => assert.ok(signaturesMatch(signature, signGatewayRequest('secret', input))));
  it('notices any change, for example pretending to be someone else', () => {
    for (const change of [{ email: 'b@inventory.test' }, { pathWithQuery: '/orders' }, { method: 'DELETE' }, { requestId: 'r2' }, { contentLength: '5' }]) {
      assert.ok(!signaturesMatch(signature, signGatewayRequest('secret', { ...input, ...change })), JSON.stringify(change));
    }
    assert.ok(!signaturesMatch(signature, signGatewayRequest('other', input)));
    assert.ok(!signaturesMatch('short', signature));
  });
});
