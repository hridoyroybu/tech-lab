'use strict';
/**
 * mock-psp — a tiny payment-provider simulator (no dependencies).
 *
 *   POST /charges            {idempotency_key, amount_minor, currency}
 *                            200 succeeded | 402 declined | faults below
 *   GET  /charges/:key       200 charge | 404 never seen
 *   GET  /admin/mode         current fault mode
 *   PUT  /admin/mode         {mode, delay_ms?, fail_rate?}
 *   GET  /admin/stats        what was charged (for "charged == credited" checks)
 *   GET  /health
 *
 * Like a real PSP it is idempotent on `idempotency_key`: the same key never
 * creates a second charge, whatever the fault mode.
 *
 * Fault modes (the interesting part):
 *   ok                    charge and answer
 *   decline               decline (402, card_declined)
 *   slow                  wait delay_ms, then charge and answer
 *   timeout_after_charge  CHARGE, then never answer (client times out) — "cut off mid-flight"
 *   error_after_charge    CHARGE, then answer 500
 *   error_before_charge   answer 503 without charging
 *   flaky                 fail_rate share of requests behave like error_after_charge
 *
 * State is in memory (bounded); restarting the container resets it.
 */
const http = require('http');
const crypto = require('crypto');

const MODES = ['ok', 'decline', 'slow', 'timeout_after_charge', 'error_after_charge', 'error_before_charge', 'flaky'];
const MAX_CHARGES = 200_000; // memory bound (~50 MB worst case)

function createPsp() {
  const charges = new Map(); // idempotency_key -> charge
  const state = { mode: 'ok', delay_ms: 3000, fail_rate: 0.3 };
  const startedAt = new Date().toISOString();
  const counters = { requests: 0, duplicate_keys: 0 };
  const hanging = new Set();

  function record(key, amount, currency, status) {
    if (charges.size >= MAX_CHARGES) charges.delete(charges.keys().next().value);
    const charge = {
      id: 'ch_' + crypto.randomBytes(8).toString('hex'),
      idempotency_key: key, amount_minor: amount, currency, status,
      decline_code: status === 'declined' ? 'card_declined' : undefined,
      created_at: new Date().toISOString(),
    };
    charges.set(key, charge);
    return charge;
  }

  function send(res, status, body) {
    if (res.destroyed) return;
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  }

  async function readJson(req) {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 16_384) throw new Error('body too large');
    }
    return raw ? JSON.parse(raw) : {};
  }

  async function handleCharge(req, res) {
    const body = await readJson(req);
    const key = String(body.idempotency_key || '');
    const amount = body.amount_minor;
    if (!key || !Number.isSafeInteger(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(body.currency || '')) {
      return send(res, 400, { error: 'idempotency_key, amount_minor (int > 0) and currency are required' });
    }

    const existing = charges.get(key);
    if (existing) {
      counters.duplicate_keys++;
      return send(res, existing.status === 'succeeded' ? 200 : 402, existing);
    }

    let mode = state.mode;
    if (mode === 'flaky') mode = Math.random() < state.fail_rate ? 'error_after_charge' : 'ok';

    switch (mode) {
      case 'decline':
        return send(res, 402, record(key, amount, body.currency, 'declined'));
      case 'error_before_charge':
        return send(res, 503, { error: 'temporarily_unavailable' });
      case 'error_after_charge':
        record(key, amount, body.currency, 'succeeded');
        return send(res, 500, { error: 'internal_error' });
      case 'timeout_after_charge': {
        record(key, amount, body.currency, 'succeeded');
        // Never answer; drop the socket after a while so it doesn't leak.
        hanging.add(res);
        setTimeout(() => { hanging.delete(res); res.destroy(); }, 60_000).unref();
        return;
      }
      case 'slow':
        await new Promise(r => setTimeout(r, state.delay_ms));
        return send(res, 200, record(key, amount, body.currency, 'succeeded'));
      default:
        return send(res, 200, record(key, amount, body.currency, 'succeeded'));
    }
  }

  async function handle(req, res) {
    counters.requests++;
    const url = new URL(req.url, 'http://psp');
    const path = url.pathname;

    if (req.method === 'GET' && path === '/health') return send(res, 200, { status: 'ok' });
    if (req.method === 'POST' && path === '/charges') return handleCharge(req, res);
    if (req.method === 'GET' && path.startsWith('/charges/')) {
      const charge = charges.get(decodeURIComponent(path.slice('/charges/'.length)));
      return charge ? send(res, 200, charge) : send(res, 404, { error: 'not_found' });
    }
    if (path === '/admin/mode' && req.method === 'GET') return send(res, 200, { ...state, modes: MODES });
    if (path === '/admin/mode' && req.method === 'PUT') {
      const body = await readJson(req);
      if (body.mode !== undefined) {
        if (!MODES.includes(body.mode)) return send(res, 400, { error: `mode must be one of ${MODES.join(', ')}` });
        state.mode = body.mode;
      }
      if (Number.isInteger(body.delay_ms) && body.delay_ms >= 0 && body.delay_ms <= 60_000) state.delay_ms = body.delay_ms;
      if (typeof body.fail_rate === 'number' && body.fail_rate >= 0 && body.fail_rate <= 1) state.fail_rate = body.fail_rate;
      return send(res, 200, { ...state, modes: MODES });
    }
    if (req.method === 'GET' && path === '/admin/stats') {
      let succeeded_count = 0, succeeded_sum = 0, declined_count = 0;
      for (const c of charges.values()) {
        if (c.status === 'succeeded') { succeeded_count++; succeeded_sum += c.amount_minor; } else declined_count++;
      }
      return send(res, 200, { started_at: startedAt, mode: state.mode, succeeded_count, succeeded_sum, declined_count, ...counters });
    }
    return send(res, 404, { error: 'route_not_found' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(err => send(res, 400, { error: String(err.message || err) }));
  });
  server.closeHanging = () => { for (const r of hanging) r.destroy(); hanging.clear(); };
  return server;
}

module.exports = { createPsp, MODES };

if (require.main === module) {
  const port = Number(process.env.PORT || 3300);
  const server = createPsp();
  server.listen(port, () => console.log(JSON.stringify({ msg: 'mock-psp listening', port })));
  const stop = () => {
    server.closeHanging();
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
