// A fake Inventory Hub for UI tests. Answers come from inventory-sample.json
// (real answers of the service, filled with generated sample data). It records
// what the page sent, and can be told to fail or to wait.
import type { Page, Route } from '@playwright/test';
import sample from './inventory-sample.json';
import type { App } from './test';

export interface Sent { method: string; path: string; query: URLSearchParams; body: any; headers: Record<string, string> }
type Answer = { status: number; body: unknown } | { hold: Promise<void> };

export class MockInventory {
  /** A copy per test, so a test can change it freely. */
  readonly data = structuredClone(sample) as any;
  readonly sent: Sent[] = [];
  private next = new Map<string, Answer>();

  constructor(private page: Page, admin = true) {
    this.data.me.isAdmin = admin;
  }

  async install(): Promise<this> {
    await this.page.route(/^http:\/\/localhost:3000\/inventory\//, route => this.handle(route));
    return this;
  }

  /** Makes the next call to "METHOD /path" fail with this error. */
  failNext(call: string, status: number, message: string): void {
    this.next.set(call, { status, body: { error: { code: 'TEST', message } } });
  }
  /** Makes the next call wait until the returned function is called. */
  holdNext(call: string): () => void {
    let release!: () => void;
    this.next.set(call, { hold: new Promise<void>(r => { release = r; }) });
    return release;
  }
  calls(method: string, path: string): Sent[] { return this.sent.filter(s => s.method === method && s.path === path); }
  last(method: string, path: string): Sent | undefined { return this.calls(method, path).at(-1); }

  private async handle(route: Route): Promise<void> {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/inventory', '');
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204 });
    this.sent.push({ method, path, query: url.searchParams, body: req.postDataJSON(), headers: req.headers() });

    const planned = this.next.get(`${method} ${path}`);
    this.next.delete(`${method} ${path}`);
    if (planned && 'hold' in planned) await planned.hold;
    else if (planned) return route.fulfill({ status: planned.status, json: planned.body });
    return route.fulfill({ json: this.answer(method, path, req.postDataJSON()) ?? null });
  }

  private answer(method: string, path: string, body: any): unknown {
    const d = this.data;
    if (method === 'GET') {
      const lists: Record<string, unknown> = {
        '/me': d.me, '/dashboard': d.dashboard, '/products': d.products, '/customers': d.customers, '/storages': d.storages,
        '/stock': d.stock, '/stock/movements': d.movements, '/orders': d.orders, '/shipments': d.shipments,
        '/samples/latest': d.latestImport, '/monitoring': d.monitoring, '/monitoring/checks': d.checks, '/monitoring/indexes': d.indexes,
      };
      if (lists[path]) return lists[path];
      if (path === `/orders/${d.crossShardOrder.orderId}`) return d.crossShardOrder;
      return path.startsWith('/orders/') ? this.orderNamed(path.split('/')[2]) : {};
    }
    const action = /^\/orders\/([^/]+)\/(allocate|release|ship|cancel)$/.exec(path);
    if (action) {
      const status = { allocate: 'allocated', release: 'pending', ship: 'shipped', cancel: 'cancelled' }[action[2]];
      return { finished: true, steps: [{ shardId: 0, text: `${action[2]} done in the home shard` }], order: { ...this.orderNamed(action[1]), status } };
    }
    if (method === 'POST' && path === '/orders') return { ...d.pendingOrder, orderId: `${body.regionId}-ORD-9001` };
    if (method === 'POST' && path === '/storages') return { storageId: `${body.regionId}-${body.code.toUpperCase()}`, shardId: 0 };
    if (method === 'POST' && path === '/stock/moves') return { before: 5, onHand: 5 + body.quantity };
    if (method === 'POST' && path === '/samples') {
      d.latestImport.job = { ...d.latestImport.job, orderCount: body.orders, status: 'running', progress: 40, message: 'Writing orders' };
      return d.latestImport.job;
    }
    return { ...body, sku: body?.sku ?? path.split('/')[2] };
  }

  /** The pending order's details, with the list row's own values on top. */
  private orderNamed(orderId: string): any {
    return { ...this.data.pendingOrder, ...this.data.orders.items.find((o: any) => o.orderId === orderId), orderId };
  }
}

/** Opens a tab of the Inventory Hub with the fake service behind it. */
export async function openInventory(app: App, tab = '', options: { admin?: boolean; prepare?: (m: MockInventory) => void } = {}): Promise<MockInventory> {
  const mock = new MockInventory(app.page, options.admin ?? true);
  options.prepare?.(mock);
  await mock.install();
  await app.open(`/inventory-hub${tab && `/${tab}`}`);
  return mock;
}
