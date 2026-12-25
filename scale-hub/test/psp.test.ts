/**
 * PSP client ↔ the real mock-psp, in-process on a random port.
 * Covers the "payment cut off mid-flight" building blocks: a timeout is
 * UNKNOWN (not failed), the charge is findable afterwards by key, and the
 * same key never charges twice.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chargePsp, lookupPsp } from '../src/domains/payments/psp-client';
import { uuidv7 } from '../src/lib/uuid';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createPsp } = require('../../mock-psp/server.js') as { createPsp: () => Server & { closeHanging(): void } };

let server: Server & { closeHanging(): void };
let base = '';

async function setMode(mode: string, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${base}/admin/mode`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, ...extra }),
  });
  assert.equal(res.status, 200);
}
async function stats() {
  return (await (await fetch(`${base}/admin/stats`)).json()) as { succeeded_count: number; succeeded_sum: number; duplicate_keys: number };
}

before(async () => {
  server = createPsp();
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.closeHanging();
  server.closeAllConnections();
  await new Promise(r => server.close(r));
});

test('ok: charge succeeds; repeating the key returns the same charge, no second charge', async () => {
  await setMode('ok');
  const key = uuidv7();
  const first = await chargePsp(key, 500, 'USD', base);
  const again = await chargePsp(key, 500, 'USD', base);
  assert.equal(first.kind, 'succeeded');
  assert.deepEqual(again, first);
  const s = await stats();
  assert.equal(s.succeeded_count, 1);
  assert.equal(s.duplicate_keys, 1);
});

test('decline is a definite failure', async () => {
  await setMode('decline');
  const r = await chargePsp(uuidv7(), 100, 'USD', base);
  assert.deepEqual(r, { kind: 'declined', code: 'card_declined' });
});

test('timeout_after_charge: client sees UNKNOWN, but the PSP did charge (lookup finds it)', async () => {
  await setMode('timeout_after_charge');
  const key = uuidv7();
  const r = await chargePsp(key, 700, 'USD', base, 300);
  assert.deepEqual(r, { kind: 'unknown', reason: 'psp_timeout' });
  const found = await lookupPsp(key, base);
  assert.equal(found.kind, 'succeeded');
});

test('error_after_charge: 500 is UNKNOWN, and the charge exists', async () => {
  await setMode('error_after_charge');
  const key = uuidv7();
  assert.deepEqual(await chargePsp(key, 900, 'USD', base), { kind: 'unknown', reason: 'psp_http_500' });
  assert.equal((await lookupPsp(key, base)).kind, 'succeeded');
});

test('error_before_charge: UNKNOWN to the client, PSP has no record → safe to resend same key', async () => {
  await setMode('error_before_charge');
  const key = uuidv7();
  assert.deepEqual(await chargePsp(key, 300, 'USD', base), { kind: 'unknown', reason: 'psp_http_503' });
  assert.deepEqual(await lookupPsp(key, base), { kind: 'not_found' });
  await setMode('ok');
  const retried = await chargePsp(key, 300, 'USD', base);
  assert.equal(retried.kind, 'succeeded');
});

test('unreachable PSP is UNKNOWN, never failed', async () => {
  const r = await chargePsp(uuidv7(), 100, 'USD', 'http://127.0.0.1:9', 500);
  assert.equal(r.kind, 'unknown');
});

test('invalid fault mode is rejected', async () => {
  const res = await fetch(`${base}/admin/mode`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'explode' }),
  });
  assert.equal(res.status, 400);
});
