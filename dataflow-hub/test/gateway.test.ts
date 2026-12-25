process.env['DATABASE_URL'] ??= 'postgresql://test:test@127.0.0.1:1/test';
process.env['GATEWAY_HMAC_SECRET'] = 'test-secret';
process.env['GATEWAY_TIMESTAMP_TOLERANCE'] = '30';
process.env['LOG_LEVEL'] = 'error';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import * as hub from '../src/lib/gateway-signature';
// The gateway's copy — the two must stay byte-for-byte compatible.
import * as gateway from '../../backend/src/lib/gateway-signature';
import { gatewayGuard } from '../src/middleware/gateway-guard';
import { AppError } from '../src/lib/errors';

const base: hub.GatewaySignatureInput = {
  timestamp: '2026-12-11T10:00:00.000Z',
  requestId: '6f1c1f5e-0000-4000-8000-000000000001',
  method: 'get',
  pathWithQuery: '/jobs?limit=10&offset=0',
  userId: 'cognito-sub-1',
  email: 'ada@example.com',
  role: 'member',
  contentLength: '',
};

test('canonical string format is pinned (v2)', () => {
  assert.equal(
    hub.canonicalGatewayString(base),
    'v2\n2026-12-11T10:00:00.000Z\n6f1c1f5e-0000-4000-8000-000000000001\nGET\n/jobs?limit=10&offset=0\ncognito-sub-1\nada@example.com\nmember\n',
  );
});

test('backend and dataflow-hub produce identical signatures', () => {
  assert.equal(gateway.canonicalGatewayString(base), hub.canonicalGatewayString(base));
  assert.equal(gateway.signGatewayRequest('s', base), hub.signGatewayRequest('s', base));
});

test('changing query, identity or length changes the signature', () => {
  const sig = hub.signGatewayRequest('s', base);
  for (const change of [
    { pathWithQuery: '/jobs?limit=100000' },
    { userId: 'someone-else' },
    { role: 'owner' },
    { email: 'eve@example.com' },
    { contentLength: '10' },
  ]) {
    assert.notEqual(hub.signGatewayRequest('s', { ...base, ...change }), sig, JSON.stringify(change));
  }
});

test('signaturesMatch is exact and length-safe', () => {
  const sig = hub.signGatewayRequest('s', base);
  assert.equal(hub.signaturesMatch(sig, sig), true);
  assert.equal(hub.signaturesMatch(sig.slice(0, -1), sig), false);
  assert.equal(hub.signaturesMatch('', sig), false);
});

/** Runs the guard and returns the error passed to next() (or undefined). */
async function runGuard(headers: Record<string, string>, originalUrl = '/jobs'): Promise<unknown> {
  const req = { headers, method: 'GET', originalUrl, path: originalUrl.split('?')[0] } as unknown as Request;
  let passed: unknown = 'not-called';
  await gatewayGuard(req, {} as Response, (err?: unknown) => { passed = err; });
  return passed;
}

function signedHeaders(overrides: Partial<hub.GatewaySignatureInput> = {}) {
  const input = { ...base, timestamp: new Date().toISOString(), method: 'GET', pathWithQuery: '/jobs', ...overrides };
  return {
    'x-user-id': input.userId,
    'x-user-email': input.email,
    'x-user-role': input.role,
    'x-request-id': input.requestId,
    'x-gateway-timestamp': input.timestamp,
    'x-gateway-hmac': hub.signGatewayRequest('test-secret', input),
  };
}

test('guard rejects requests without gateway headers', async () => {
  const err = await runGuard({});
  assert.ok(err instanceof AppError);
  assert.equal(err.statusCode, 403);
});

test('guard rejects stale timestamps', async () => {
  const err = await runGuard(signedHeaders({ timestamp: new Date(Date.now() - 120_000).toISOString() }));
  assert.ok(err instanceof AppError);
  assert.match(err.message, /expired/);
});

test('guard rejects a tampered user id', async () => {
  const headers = { ...signedHeaders(), 'x-user-id': 'attacker' };
  const err = await runGuard(headers);
  assert.ok(err instanceof AppError);
  assert.match(err.message, /signature/);
});

test('guard rejects a tampered query string', async () => {
  const err = await runGuard(signedHeaders(), '/jobs?limit=999999');
  assert.ok(err instanceof AppError);
  assert.match(err.message, /signature/);
});
