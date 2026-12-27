import '../support/env';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { parseHaproxyCsv, percentile } from '../../src/platform/overload';
import { PspGuard } from '../../src/platform/psp-guard';

describe('PspGuard: protects us from a slow or broken payment company', () => {
  let now: number, guard: PspGuard;
  beforeEach(() => {
    now = 0;
    guard = new PspGuard({ maxInflight: 2, failureThreshold: 3, cooldownMs: 5000, now: () => now });
  });

  function call() {
    const answer = guard.tryAcquire();
    if (!answer.ok) throw new Error(`refused: ${answer.reason}`);
    return answer.release;
  }
  const fail = (times: number) => { for (let i = 0; i < times; i++) call()('failure'); };
  const state = () => guard.snapshot().state;

  it('allows only two calls at the same time', () => {
    const finish = call();
    call();
    assert.throws(call, /PSP_BUSY/);

    finish('ok');
    finish('ok'); // finishing twice counts once
    assert.equal(guard.snapshot().inflight, 1);
    call();
  });

  it('stops calling after three failures in a row, and says when to come back', () => {
    fail(2);
    call()('ok'); // starts counting again
    fail(2);
    assert.equal(state(), 'closed');

    fail(1);
    assert.equal(state(), 'open');
    const refused = guard.tryAcquire();
    assert.ok(!refused.ok);
    assert.deepEqual([refused.reason, refused.retryAfterS], ['CIRCUIT_OPEN', 5]);
  });

  it('after a pause it tries one call, and goes on when that works', () => {
    fail(3);
    now = 5000;

    const finish = call();
    assert.equal(state(), 'half_open');
    assert.throws(call, /refused/, 'only one try at a time');
    finish('ok');
    assert.equal(state(), 'closed');
  });

  it('when that try fails, it pauses again', () => {
    fail(3);
    now = 6000;
    fail(1);

    now = 10_000;
    assert.throws(call, /CIRCUIT_OPEN/);
    now = 11_000;
    call();
  });
});

describe('load numbers', () => {
  it('percentile takes the nearest value', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    assert.deepEqual([0.5, 0.95, 0.99].map(p => percentile(values, p)), [50, 95, 99]);
    assert.equal(percentile([], 0.5), null);
  });

  it('reads the servers from the load balancer report', () => {
    const header = '# pxname,svname,qcur,qmax,scur,smax,slim,stot,bin,bout,dreq,dresp,ereq,econ,eresp,wretr,wredis,status,hrsp_1xx,hrsp_2xx,hrsp_3xx,hrsp_4xx,hrsp_5xx,hrsp_other';
    const line = (proxy: string, server: string, status: string, open: number, ok: number, failed: number) =>
      [proxy, server, 0, 0, open, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, status, 0, ok, 0, 0, failed, 0].join(',');

    const servers = parseHaproxyCsv([
      header, line('api', 'FRONTEND', 'OPEN', 9, 0, 0), line('scale_api', 'api1', 'UP', 3, 100, 2),
      line('scale_api', 'api2', 'DOWN', 0, 50, 0), line('scale_api', 'BACKEND', 'UP', 3, 150, 2),
    ].join('\n'));

    assert.deepEqual(servers.map(s => [s.server, s.status, s.currentConnections, s.responses, s.responses5xx, s.retries]),
      [['api1', 'UP', 3, 102, 2, 1], ['api2', 'DOWN', 0, 50, 0, 1]]);
  });
});
