import { api } from '../support/app';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { rateLimitRouter } from '../../src/routes/rate-limit.routes';

const http = api({ '/limit': rateLimitRouter });
let visitor = 0;

describe('rate limit labs', () => {
  // The clock is moved by hand. It starts exactly at the beginning of a 10-second window.
  beforeEach(() => { visitor++; mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 }); });
  afterEach(() => mock.timers.reset());

  const wait = (ms: number) => mock.timers.tick(ms);
  const call = (algorithm: string, client = `visitor-${visitor}`) =>
    http.post(`/limit/${algorithm}/request`).set('x-demo-client', client);
  /** Sends requests and returns how many were allowed. */
  async function allowed(algorithm: string, requests: number): Promise<number> {
    let count = 0;
    for (let i = 0; i < requests; i++) if ((await call(algorithm)).status === 200) count++;
    return count;
  }

  it('token bucket: allows a burst of 8, then 2 more per second', async () => {
    assert.equal(await allowed('token-bucket', 10), 8);
    assert.equal((await call('token-bucket')).body.retryAfterMs, 500);

    wait(1000);
    assert.equal(await allowed('token-bucket', 5), 2);
  });

  it('token bucket: never saves up more than 8', async () => {
    await allowed('token-bucket', 8);
    wait(3_600_000);
    assert.equal(await allowed('token-bucket', 10), 8);
  });

  it('fixed window: allows 12 within two seconds around the border of two windows', async () => {
    wait(9000);
    assert.equal(await allowed('fixed-window', 7), 6);
    wait(1000);
    assert.equal(await allowed('fixed-window', 7), 6);
  });

  it('sliding window: does not have that weakness', async () => {
    wait(9000);
    assert.equal(await allowed('sliding-window', 7), 6);
    wait(1000);
    assert.equal(await allowed('sliding-window', 7), 0);
    wait(9000);
    assert.equal(await allowed('sliding-window', 7), 6);
  });

  it('counts every visitor separately, and reset starts again', async () => {
    await allowed('fixed-window', 7);
    assert.equal((await call('fixed-window', 'someone-else')).status, 200);
    assert.equal((await call('fixed-window')).status, 429);

    await http.post('/limit/fixed-window/reset').set('x-demo-client', `visitor-${visitor}`);
    assert.equal((await call('fixed-window')).status, 200);
  });
});
