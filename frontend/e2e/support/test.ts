// Every browser test starts here:  import { expect, test } from '../support/test';
import { expect, test as base, type Page, type Request } from '@playwright/test';
import { showWhatHappens } from './watch';

export { expect };

type Json = object | string | number | null;
interface Answer { status?: number; json?: Json; headers?: Record<string, string> }
/** What the fake backend answers: a fixed value, or a function of the request. */
export type Reply = Json | ((request: Request) => Answer);

/** The app in a browser, with somebody signed in and a backend that does not exist. */
export class App {
  /** Errors of the page itself. A request that fails because there is no backend is not one. */
  readonly errors: string[] = [];

  constructor(readonly page: Page) {
    page.on('pageerror', e => this.errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/Failed to load resource|HttpErrorResponse|WebSocket|Socket connection/.test(m.text())) this.errors.push(m.text());
    });
  }

  /** Nothing leaves this computer: other websites and the backend cannot be reached. */
  async isolate(): Promise<void> {
    const own = /^(http:\/\/localhost:43\d\d|data:|blob:)/;
    await this.page.route(url => !own.test(url.href), route => route.abort());
    await this.page.routeWebSocket(/localhost:3000/, socket => socket.close());
  }

  /** A made-up session. The token is never sent to a real server. */
  async signIn(email = 'ui-test@example.invalid'): Promise<void> {
    await this.page.addInitScript(address => {
      const part = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
      const token = `${part({ alg: 'none' })}.${part({ sub: 'ui-test', email: address })}.x`;
      localStorage.setItem('access_token', token);
      localStorage.setItem('id_token', token);
      localStorage.setItem('expires_at', String(Date.now() + 24 * 3600 * 1000)); // so the app never refreshes it
    }, email);
  }

  /** The fake backend answers this path, for example '/api/redis/info' or 'POST /scale/accounts'. */
  async answer(call: string, reply: Reply): Promise<Request[]> {
    const [path, method] = call.split(' ').reverse();
    const received: Request[] = [];
    await this.page.route(url => url.origin === 'http://localhost:3000' && url.pathname === path, route => {
      const request = route.request();
      if (method && request.method() !== method) return route.fallback();
      received.push(request);
      const { status = 200, json, headers }: Answer = typeof reply === 'function' ? reply(request) : { json: reply };
      return route.fulfill({ status, json, headers: { 'access-control-expose-headers': '*', ...headers } });
    });
    return received;
  }

  /** Opens a page of the app, for example '/hashing'. */
  async open(path = '/'): Promise<void> {
    await this.page.goto(`.${path}`);
  }

  get main() { return this.page.locator('.main-content'); }
}

export const test = base.extend<{ signedIn: boolean; app: App; watch: void }>({
  /** test.use({ signedIn: false }) starts as a visitor. */
  signedIn: [true, { option: true }],
  app: async ({ page, signedIn }, use) => {
    const app = new App(page);
    await app.isolate();
    if (signedIn) await app.signIn();
    await use(app);
  },
  watch: [async ({ page }, use, info) => {
    if (process.env['PW_WATCH']) await showWhatHappens(page, info.titlePath.slice(1).join(' › '));
    await use();
  }, { auto: true }],
});
