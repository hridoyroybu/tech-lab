import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signGatewayRequest } from '../src/lib/gateway-signature';
import { signGatewayRequest as backendSign } from '../../backend/src/lib/gateway-signature';
import { verifyGatewayHeaders } from '../src/platform/gateway-auth';
import { HttpError } from '../src/lib/errors';

const SECRET = 'test-secret';
const NOW = Date.parse('2026-12-11T10:00:00.000Z');

function signedHeaders(over: Partial<Record<string, string>> = {}, path = '/accounts?limit=5', method = 'GET') {
  const base = {
    'x-gateway-timestamp': new Date(NOW).toISOString(),
    'x-request-id': '11111111-2222-4333-8444-555555555555',
    'x-user-id': 'user-1',
    'x-user-email': 'u@example.test',
    'x-user-role': 'member',
  };
  const hmac = backendSign(SECRET, {
    timestamp: base['x-gateway-timestamp'], requestId: base['x-request-id'], method, pathWithQuery: path,
    userId: base['x-user-id'], email: base['x-user-email'], role: base['x-user-role'], contentLength: '',
  });
  return { ...base, 'x-gateway-hmac': hmac, ...over };
}

const code = (fn: () => unknown) => {
  try { fn(); return 'ok'; } catch (e) { return e instanceof HttpError ? `${e.status} ${e.code}` : String(e); }
};

test('scale-hub signature copy matches the backend (gateway) copy', () => {
  const input = {
    timestamp: '2026-12-11T10:00:00.000Z', requestId: 'r1', method: 'post', pathWithQuery: '/a?b=1',
    userId: 'u', email: 'e', role: 'admin', contentLength: '12',
  };
  assert.equal(signGatewayRequest(SECRET, input), backendSign(SECRET, input));
});

test('valid gateway headers → identity', () => {
  const id = verifyGatewayHeaders(signedHeaders(), 'GET', '/accounts?limit=5', SECRET, 30, NOW);
  assert.deepEqual(id, { userId: 'user-1', email: 'u@example.test', role: 'member', requestId: '11111111-2222-4333-8444-555555555555' });
});

test('no gateway headers → null (anonymous; caller decides)', () => {
  assert.equal(verifyGatewayHeaders({}, 'GET', '/accounts', SECRET, 30, NOW), null);
});

test('tampering, missing headers and stale timestamps → 403', () => {
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders(), 'GET', '/accounts?limit=500', SECRET, 30, NOW)), '403 GATEWAY_SIGNATURE_INVALID');
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders(), 'DELETE', '/accounts?limit=5', SECRET, 30, NOW)), '403 GATEWAY_SIGNATURE_INVALID');
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders({ 'x-user-id': 'someone-else' }), 'GET', '/accounts?limit=5', SECRET, 30, NOW)), '403 GATEWAY_SIGNATURE_INVALID');
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders({ 'x-user-role': 'admin' }), 'GET', '/accounts?limit=5', SECRET, 30, NOW)), '403 GATEWAY_SIGNATURE_INVALID');
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders(), 'GET', '/accounts?limit=5', 'other-secret', 30, NOW)), '403 GATEWAY_SIGNATURE_INVALID');
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders({ 'x-request-id': '' }), 'GET', '/accounts?limit=5', SECRET, 30, NOW)), '403 GATEWAY_HEADERS_MISSING');
  assert.equal(code(() => verifyGatewayHeaders(signedHeaders(), 'GET', '/accounts?limit=5', SECRET, 30, NOW + 31_000)), '403 GATEWAY_EXPIRED');
});
