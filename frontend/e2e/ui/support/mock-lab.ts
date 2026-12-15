// A fake PostgreSQL lab backend for UI tests. It answers every /api/postgres-lab
// call from fixtures, records what the page sent, and can be told to fail or
// to hold a response (to test busy states). Any other backend call is answered
// with an empty 200 so the page never reaches a real server.
import type { Page, Request, Route } from '@playwright/test';
import type { LabSummary } from '../../../src/features/postgres-lab/postgres-lab.api';
import {
  actionResponse, emptySummary, sampleDashboard, sampleSummary, writeResponse,
} from '../../../src/features/postgres-lab/testing/fixtures';

export interface Sent { method: string; path: string; body: unknown }

type Override = { status: number; body: unknown } | { hold: Promise<void> };

/** A fake signed-in session. The token is never sent to a real server. */
export async function fakeLogin(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
    const idToken = `${b64({ alg: 'none' })}.${b64({ sub: 'ui-test', email: 'ui-test@example.invalid' })}.x`;
    localStorage.setItem('access_token', 'ui-test-access-token');
    localStorage.setItem('id_token', idToken);
    // Far in the future, so the app never tries to refresh it.
    localStorage.setItem('expires_at', String(Date.now() + 24 * 3600 * 1000));
  });
}

export class MockLab {
  summary: LabSummary = sampleSummary();
  readonly sent: Sent[] = [];
  private overrides = new Map<string, Override>();

  constructor(private page: Page) {}

  /** Installs the routes. Later routes win in Playwright, so the catch-all goes first. */
  async install(): Promise<this> {
    await this.page.route(/^http:\/\/localhost:3000\//, route => route.fulfill({ status: 200, json: {} }));
    await this.page.route(/\/api\/postgres-lab\//, route => this.handle(route));
    return this;
  }

  /** Makes the next call to `METHOD /path` (path after /api/postgres-lab) answer differently. */
  failNext(method: string, path: string, status: number, body: unknown): void {
    this.overrides.set(`${method} ${path}`, { status, body });
  }

  /** Holds the next call until the returned release() is called. */
  holdNext(method: string, path: string): () => void {
    let release!: () => void;
    this.overrides.set(`${method} ${path}`, { hold: new Promise<void>(r => (release = r)) });
    return () => release();
  }

  /** Calls the page sent for one endpoint. */
  calls(method: string, path: string): Sent[] {
    return this.sent.filter(s => s.method === method && s.path === path);
  }

  private async handle(route: Route): Promise<void> {
    const req: Request = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204 });
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/postgres-lab/, '');
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = req.postData(); }
    this.sent.push({ method, path, body });

    const key = `${method} ${path}`;
    const override = this.overrides.get(key);
    if (override) {
      this.overrides.delete(key);
      if ('hold' in override) await override.hold;
      else return route.fulfill({ status: override.status, json: override.body });
    }
    return route.fulfill({ status: 200, json: this.respond(method, path, body) });
  }

  private respond(method: string, path: string, body: unknown): unknown {
    if (method === 'GET' && path === '/summary') return this.summary;
    if (method === 'GET' && path === '/dashboard') return sampleDashboard();
    if (method === 'POST' && path === '/clear') {
      this.summary = emptySummary();
      return writeResponse('All data cleared.', this.summary);
    }
    if (method === 'POST' && path === '/reset') {
      this.summary = sampleSummary();
      return writeResponse('Sample data loaded.', this.summary);
    }
    const action = /^\/orders\/([^/]+)\/(allocate|release|ship|cancel)$/.exec(path);
    if (method === 'POST' && action) {
      const status = { allocate: 'allocated', release: 'pending', ship: 'shipped', cancel: 'cancelled' }[action[2]]!;
      this.summary = {
        ...this.summary,
        orders: this.summary.orders.map(o => o.orderId === action[1] ? { ...o, status: status as never } : o),
      };
      return actionResponse(action[1], status, true, this.summary);
    }
    const b = (body ?? {}) as Record<string, unknown>;
    if (method === 'POST' && path === '/warehouses') return writeResponse(`Storage ${b['warehouseId']} created.`, this.summary);
    if (method === 'POST' && path === '/orders') return writeResponse('Order ORD-9005 created with 1 line(s).', this.summary);
    if (method === 'POST' && path === '/stock') return writeResponse(`${b['sku']} at ${b['warehouseId']}: updated.`, this.summary);
    return writeResponse('Saved.', this.summary);
  }
}

/** Fake login + mocked API + open the lab page. */
export async function openLab(page: Page, setup?: (lab: MockLab) => void): Promise<MockLab> {
  await fakeLogin(page);
  const lab = await new MockLab(page).install();
  setup?.(lab);
  await page.goto('/postgres-lab');
  // Wait until Angular has drawn the page. (The goto step's own snapshot is taken
  // when the HTML loads, before Angular renders, so in the trace viewer it looks blank.)
  await page.getByRole('heading', { name: 'PostgreSQL Fulfillment Lab' }).waitFor();
  return lab;
}
