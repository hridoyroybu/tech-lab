/* k6 load test for scale-hub (slice 5). Runs in the `k6` container (profile "loadtest").
 *
 *   docker compose --profile loadtest run --rm k6 run payments.js                       # 100 req/s for 30 s
 *   docker compose --profile loadtest run --rm -e RATE=200 -e DURATION=60s k6 run payments.js
 *   docker compose --profile loadtest run --rm -e PROFILE=ramp -e RATE=1500 k6 run payments.js   # find the limit → shedding
 *   docker compose --profile loadtest run --rm -e PSP_MODE=slow -e PSP_DELAY_MS=1500 -e RATE=300 -e WRITE_SHARE=0.5 k6 run payments.js  # bulkhead
 *   docker compose --profile loadtest run --rm -e PSP_MODE=timeout_after_charge -e RATE=60 k6 run payments.js  # circuit breaker
 *
 * Env: RATE (req/s, or ramp target), DURATION, PROFILE=steady|ramp, WRITE_SHARE (0..1, default 0.3),
 *      ACCOUNTS (default 50), PSP_MODE (card processor mode during the test; reset to ok afterwards).
 *
 * 503s with a Retry-After are *expected* under overload (shed / circuit open): they are
 * counted separately, not as failures. "unexpected_errors" must stay ~0.
 */
import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://scale-lb:3200';
const RATE = Number(__ENV.RATE || 100);
const DURATION = __ENV.DURATION || '30s';
const PROFILE = __ENV.PROFILE || 'steady';
const WRITE_SHARE = Number(__ENV.WRITE_SHARE || 0.3);
const ACCOUNTS = Number(__ENV.ACCOUNTS || 50);
const PSP_MODE = __ENV.PSP_MODE || 'ok';
const PSP_DELAY_MS = Number(__ENV.PSP_DELAY_MS || 3000); // used by PSP_MODE=slow (scale-hub times out at 2000)

const shed = new Counter('shed_503');
const circuit = new Counter('psp_guard_503');
const unexpected = new Rate('unexpected_errors');
const replays = new Counter('payment_replays');

http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 503));

export const options = {
  scenarios: PROFILE === 'ramp'
    ? {
        ramp: {
          executor: 'ramping-arrival-rate', startRate: 50, timeUnit: '1s',
          preAllocatedVUs: 100, maxVUs: 600,
          stages: [{ target: RATE, duration: DURATION }, { target: RATE, duration: '15s' }],
        },
      }
    : {
        steady: {
          executor: 'constant-arrival-rate', rate: RATE, timeUnit: '1s', duration: DURATION,
          preAllocatedVUs: 50, maxVUs: 400,
        },
      },
  thresholds: {
    unexpected_errors: ['rate<0.01'],
    // Reads must stay fast even when the card processor is slow (bulkhead).
    'http_req_duration{kind:read,expected_response:true}': ['p(95)<500'],
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

const json = { headers: { 'content-type': 'application/json' } };

export function setup() {
  const mode = http.put(`${BASE}/admin/psp/mode`, JSON.stringify({ mode: PSP_MODE, delay_ms: PSP_DELAY_MS }), json);
  check(mode, { 'psp mode set': r => r.status === 200 });
  const ids = [];
  for (let i = 0; i < ACCOUNTS; i++) {
    const r = http.post(`${BASE}/accounts`, JSON.stringify({ owner: 'k6-load', currency: 'USD' }), json);
    if (r.status === 201) ids.push(r.json('account_id'));
  }
  if (ids.length === 0) throw new Error('could not create any account — is the scale profile up?');
  return { ids };
}

function key() {
  return `k6-${__VU}-${__ITER}-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

function classify(res) {
  if (res.status === 503) {
    if (res.headers['X-Shed'] === '1') shed.add(1);
    else circuit.add(1);
    unexpected.add(false);
    return;
  }
  unexpected.add(res.status === 0 || res.status >= 400);
}

export default function (data) {
  const id = data.ids[Math.floor(Math.random() * data.ids.length)];
  if (Math.random() < WRITE_SHARE) {
    const res = http.post(`${BASE}/accounts/${id}/payments`,
      JSON.stringify({ amount_minor: 1 + Math.floor(Math.random() * 500), currency: 'USD' }),
      { headers: { 'content-type': 'application/json', 'idempotency-key': key() }, tags: { kind: 'payment' } });
    if (res.headers['Idempotent-Replayed'] === 'true') replays.add(1);
    classify(res);
  } else {
    classify(http.get(`${BASE}/accounts/${id}`, { tags: { kind: 'read' } }));
  }
}

export function teardown() {
  http.put(`${BASE}/admin/psp/mode`, JSON.stringify({ mode: 'ok', delay_ms: 3000 }), json);
}
