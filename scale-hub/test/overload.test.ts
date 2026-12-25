import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PspGuard } from '../src/platform/psp-guard';
import { parseHaproxyCsv, percentile } from '../src/platform/overload';

function guard(now: { t: number }) {
  return new PspGuard({ maxInflight: 2, failureThreshold: 3, cooldownMs: 5000, now: () => now.t });
}
function take(g: PspGuard) {
  const a = g.tryAcquire();
  if (!a.ok) throw new Error(`refused: ${a.reason}`);
  return a.release;
}

test('bulkhead: refuses beyond maxInflight, frees on release', () => {
  const g = guard({ t: 0 });
  const r1 = take(g);
  take(g);
  const third = g.tryAcquire();
  assert.equal(third.ok, false);
  assert.equal(!third.ok && third.reason, 'PSP_BUSY');
  r1('ok');
  r1('ok'); // double release is ignored
  assert.equal(g.snapshot().inflight, 1);
  assert.equal(g.tryAcquire().ok, true);
});

test('breaker: opens after N consecutive failures, half-opens after cooldown, closes on success', () => {
  const now = { t: 0 };
  const g = guard(now);
  for (let i = 0; i < 2; i++) take(g)('failure');
  take(g)('ok');                                   // success resets the streak
  for (let i = 0; i < 3; i++) take(g)('failure');
  assert.equal(g.snapshot().state, 'open');
  const refused = g.tryAcquire();
  assert.equal(!refused.ok && refused.reason, 'CIRCUIT_OPEN');
  assert.equal(!refused.ok && refused.retryAfterS, 5);

  now.t = 5000;                                    // cooldown over → one trial
  const trial = take(g);
  assert.equal(g.snapshot().state, 'half_open');
  assert.equal(g.tryAcquire().ok, false, 'only one trial at a time');
  trial('ok');
  assert.equal(g.snapshot().state, 'closed');
});

test('breaker: failed trial re-opens for another cooldown', () => {
  const now = { t: 0 };
  const g = guard(now);
  for (let i = 0; i < 3; i++) take(g)('failure');
  now.t = 6000;
  take(g)('failure');
  assert.equal(g.snapshot().state, 'open');
  now.t = 10_000;
  assert.equal(g.tryAcquire().ok, false, 'still cooling down (re-opened at 6000)');
  now.t = 11_000;
  assert.equal(g.tryAcquire().ok, true);
});

test('percentile (nearest rank)', () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(xs, 0.5), 50);
  assert.equal(percentile(xs, 0.95), 95);
  assert.equal(percentile(xs, 0.99), 99);
  assert.equal(percentile([], 0.5), null);
});

test('parseHaproxyCsv picks the API servers and sums responses', () => {
  const header = '# pxname,svname,qcur,qmax,scur,smax,slim,stot,bin,bout,dreq,dresp,ereq,econ,eresp,wretr,wredis,status,hrsp_1xx,hrsp_2xx,hrsp_3xx,hrsp_4xx,hrsp_5xx,hrsp_other';
  const row = (px: string, sv: string, status: string, scur: number, h2: number, h5: number) =>
    [px, sv, 0, 0, scur, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, status, 0, h2, 0, 0, h5, 0].join(',');
  const csv = [header, row('api', 'FRONTEND', 'OPEN', 9, 0, 0), row('scale_api', 'api1', 'UP', 3, 100, 2),
    row('scale_api', 'api2', 'DOWN', 0, 50, 0), row('scale_api', 'BACKEND', 'UP', 3, 150, 2)].join('\n');
  const rows = parseHaproxyCsv(csv);
  assert.deepEqual(rows.map(r => [r.server, r.status, r.currentConnections, r.responses, r.responses5xx, r.retries]),
    [['api1', 'UP', 3, 102, 2, 1], ['api2', 'DOWN', 0, 50, 0, 1]]);
});
