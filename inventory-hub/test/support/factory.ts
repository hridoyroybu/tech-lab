import assert from 'node:assert/strict';
import { ConsistencyChecker } from '../../src/monitoring/consistency-checker';
import type { TestApp } from './test-app';

/** Short ways to create test data through the real API. */
export class Factory {
  private counter = 0;
  constructor(private readonly app: TestApp) {}

  async product(overrides: object = {}) {
    const n = ++this.counter;
    return this.ok(await this.app.admin.post('/products', { sku: `SKU-${n}`, name: `Product ${n}`, category: 'Test', unitPrice: 10, reorderPoint: 5, ...overrides }), 201);
  }

  async storage(regionId: string, code: string, overrides: object = {}): Promise<string> {
    const body = await this.ok(await this.app.admin.post('/storages', { regionId, code, name: `${regionId} ${code}`, capacityUnits: 1000, pickPriority: 1, ...overrides }), 201);
    return body.storageId;
  }

  async customer(overrides: object = {}) {
    const n = ++this.counter;
    return this.ok(await this.app.admin.post('/customers', { name: `Customer ${n}`, email: `c${n}@inventory.test`, segment: 'consumer', city: 'Dhaka', ...overrides }), 201);
  }

  async receive(storageId: string, sku: string, quantity: number) {
    return this.ok(await this.app.admin.post('/stock/moves', { storageId, sku, mode: 'receive', quantity }), 200);
  }

  async order(customerId: string, lines: [string, number][], overrides: object = {}) {
    return this.ok(await this.app.admin.post('/orders', {
      regionId: 'DHK', customerId, priority: 'standard', lines: lines.map(([sku, quantity]) => ({ sku, quantity })), ...overrides,
    }), 201);
  }

  /** {"DHK-MAIN": [onHand, reserved], …} for one product. */
  async stockOf(sku: string): Promise<Record<string, [number, number]>> {
    const { body } = await this.app.admin.get(`/stock?sku=${sku}`);
    return Object.fromEntries(body.items.map((i: any) => [i.storageId, [i.onHand, i.reserved]]));
  }

  /** After any test the books must be right: this is the strongest check we have. */
  async assertConsistent(): Promise<void> {
    for (const check of await this.app.get(ConsistencyChecker).run()) {
      assert.equal(check.ok, true, `${check.name}: ${check.problems} problem(s)`);
    }
  }

  private ok(answer: { status: number; body: any }, status: number) {
    assert.equal(answer.status, status, JSON.stringify(answer.body));
    return answer.body;
  }
}
