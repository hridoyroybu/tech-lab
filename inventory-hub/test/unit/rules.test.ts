// The business rules, without any database: entities, planner, shortages, stock health.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConflictError } from '../../src/common/errors';
import { InventoryItem, Order, OrderLine, ORDER_STATUSES, Storage } from '../../src/database/entities';
import { AllocationPlanner } from '../../src/stock/allocation-planner';
import { OpenLine, ShortageCalculator } from '../../src/dashboard/shortage-calculator';
import { StockHealth } from '../../src/dashboard/stock-health';
import { InsightWriter } from '../../src/dashboard/insight-writer';

const item = (storageId: string, sku: string, onHand: number, reserved = 0) => Object.assign(new InventoryItem(), { storageId, sku, onHand, reserved });
const storage = (storageId: string, pickPriority: number) =>
  Object.assign(new Storage(), { storageId, regionId: storageId.slice(0, 3), pickPriority, capacityUnits: 100 });
const line = (lineNo: number, quantity: number, unitPriceCents: number) =>
  Object.assign(new OrderLine(), { lineNo, sku: `S${lineNo}`, quantity, unitPriceCents, allocatedQty: 0, shippedQty: 0 });
const order = (status: Order['status']) => {
  const o = Object.assign(new Order(), { orderId: 'DHK-ORD-1', status, allocationId: null, remoteShards: [] });
  o.setLines([line(1, 2, 1999), line(2, 3, 10)]);
  return o;
};

describe('InventoryItem', () => {
  it('keeps on hand and reserved right through reserve, release and ship', () => {
    const i = item('DHK-A', 'X', 10);
    i.reserve(7);
    assert.deepEqual([i.onHand, i.reserved, i.available], [10, 7, 3]);
    i.release(2);
    i.ship(5);
    assert.deepEqual([i.onHand, i.reserved, i.available], [5, 0, 5]);
  });
  it('never promises more than is available', () => {
    const i = item('DHK-A', 'X', 10, 8);
    assert.throws(() => i.reserve(3), ConflictError);
    assert.equal(i.reserved, 8);
  });
  it('returns the difference for receive, remove and count', () => {
    const i = item('DHK-A', 'X', 10);
    assert.deepEqual([i.move('receive', 5), i.move('remove', 3), i.move('count', 20), i.onHand], [5, -3, 8, 20]);
  });
  it('can not go below zero or below what orders have reserved', () => {
    assert.throws(() => item('DHK-A', 'X', 2).move('remove', 3), /cannot remove 3/);
    assert.throws(() => item('DHK-A', 'X', 9, 6).move('count', 5), /cannot go below 6/);
  });
});

describe('Storage', () => {
  it('holds exactly its capacity, not one more', () => {
    storage('DHK-A', 1).assertFits(100);
    assert.throws(() => storage('DHK-A', 1).assertFits(101), ConflictError);
  });
});

describe('Order', () => {
  it('adds up units and money in cents', () => {
    const o = order('pending');
    assert.deepEqual([o.units, o.totalCents], [5, 4028]);
  });
  it('allows each action only in the right status', () => {
    const allowed = (action: Parameters<Order['can']>[0]) => ORDER_STATUSES.filter(s => order(s).can(action));
    assert.deepEqual(allowed('allocate'), ['pending', 'backordered']);
    assert.deepEqual(allowed('ship'), ['allocated']);
    assert.deepEqual(allowed('release'), ['allocated']);
    assert.deepEqual(allowed('cancel'), ['pending', 'backordered', 'allocated']);
    assert.deepEqual(allowed('delete'), ['pending', 'backordered', 'cancelled']);
    assert.throws(() => order('processing').assertCan('cancel'), /still being processed/);
  });
  it('reserves every line when allocated and gives everything back when released', () => {
    const o = order('pending');
    o.markAllocated('a1', [1]);
    assert.deepEqual([o.status, o.lines.map(l => l.allocatedQty), o.remoteShards], ['allocated', [2, 3], [1]]);
    o.markReleased();
    assert.deepEqual([o.status, o.lines.map(l => l.allocatedQty), o.remoteShards, o.allocationId], ['pending', [0, 0], [], null]);
  });
});

describe('AllocationPlanner', () => {
  const planner = new AllocationPlanner();
  const storages = new Map([storage('DHK-A', 2), storage('DHK-B', 1), storage('SYL-A', 1)].map(s => [s.storageId, s]));
  const items = [item('SYL-A', 'X', 50), item('DHK-A', 'X', 5), item('DHK-B', 'X', 4, 1)];

  it('uses the own region first, then the lowest pick priority', () => {
    const picks = planner.plan([{ lineNo: 1, sku: 'X', quantity: 10 }], items, storages, 'DHK');
    assert.deepEqual(picks.map(p => [p.storageId, p.quantity]), [['DHK-B', 3], ['DHK-A', 5], ['SYL-A', 2]]);
  });
  it('stops as soon as the order is full', () => {
    assert.equal(planner.plan([{ lineNo: 1, sku: 'X', quantity: 3 }], items, storages, 'DHK').length, 1);
  });
  it('tells what is still missing, per line', () => {
    const needs = [{ lineNo: 1, sku: 'X', quantity: 60 }, { lineNo: 2, sku: 'Y', quantity: 4 }];
    const picks = planner.plan(needs, items, storages, 'DHK');
    assert.deepEqual(planner.missing(needs, picks).map(n => [n.sku, n.quantity]), [['X', 2], ['Y', 4]]);
  });
});

describe('ShortageCalculator', () => {
  const open = (orderId: string, need: number, priority: OpenLine['priority'], orderDate: string, sku = 'X'): OpenLine =>
    ({ orderId, sku, need, priority, orderDate, customerName: orderId, orderValue: 100 });

  it('serves VIP first, then the oldest; the rest is at risk', () => {
    const lines = [open('old', 5, 'standard', '2026-01-01'), open('new', 5, 'standard', '2026-01-09'), open('vip', 5, 'vip', '2026-01-10')];
    const { orders, blockers } = new ShortageCalculator().calculate(lines, new Map([['X', 12]]));
    assert.deepEqual(orders.map(o => [o.orderId, o.shortUnits]), [['new', 3]]);
    assert.deepEqual(blockers, [{ sku: 'X', orders: 1, shortUnits: 3, valueAtRisk: 100 }]);
  });
  it('names every product an order waits for', () => {
    const { orders } = new ShortageCalculator().calculate([open('a', 1, 'vip', '2026-01-01', 'X'), open('a', 2, 'vip', '2026-01-01', 'Y')], new Map());
    assert.deepEqual(orders.map(o => [o.blockedBy, o.shortUnits, o.value]), [[['X', 'Y'], 3, 100]]);
  });
});

describe('StockHealth', () => {
  const evaluate = (onHand: number, reserved: number, openDemand: number, shipped14d = 0) =>
    new StockHealth().evaluate([{ sku: 'X', name: 'X', reorderPoint: 10, onHand, reserved, openDemand, openOrders: 1, shipped14d }])[0]!;

  it('net = available − open demand', () => {
    const r = evaluate(20, 0, 35);
    assert.deepEqual([r.available, r.net, r.status, r.suggested], [20, -15, 'short', 35]);
  });
  it('reorder starts exactly at the reorder point', () => {
    assert.equal(evaluate(20, 5, 5).status, 'reorder'); // net 10
    const ok = evaluate(21, 5, 5); // net 11
    assert.deepEqual([ok.status, ok.suggested], ['ok', 0]);
  });
  it('days of cover come from the last 14 days; unknown without sales', () => {
    assert.equal(evaluate(30, 0, 0, 28).daysOfCover, 15);
    assert.equal(evaluate(30, 0, 0).daysOfCover, null);
  });
  it('lists the most urgent product first', () => {
    const base = { name: '', reorderPoint: 5, reserved: 0, openOrders: 0, shipped14d: 0 };
    const rows = new StockHealth().evaluate([
      { ...base, sku: 'fine', onHand: 99, openDemand: 0 }, { ...base, sku: 'low', onHand: 3, openDemand: 0 }, { ...base, sku: 'short', onHand: 0, openDemand: 4 },
    ]);
    assert.deepEqual(rows.map(r => r.sku), ['short', 'low', 'fine']);
  });
});

describe('InsightWriter', () => {
  const facts = { openOrders: 2, readyOrders: 0, readyValue: 0, stockValue: 0, storages: [], health: [], blockers: [] };
  it('gives good news when nothing is wrong', () => {
    assert.deepEqual(new InsightWriter().write(facts).map(i => i.severity), ['good']);
  });
  it('puts a blocking product first', () => {
    const [first] = new InsightWriter().write({ ...facts, blockers: [{ sku: 'X', orders: 2, shortUnits: 7, valueAtRisk: 500 }] });
    assert.equal(first!.severity, 'critical');
    assert.match(first!.detail, /7 unit/);
  });
});
