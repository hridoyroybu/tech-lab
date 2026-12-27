import '../support/env';
import { signedHeaders } from '../support/gateway';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { signGatewayRequest as gatewaySign } from '../../../backend/src/lib/gateway-signature';
import { HttpError } from '../../src/lib/errors';
import { signGatewayRequest } from '../../src/lib/gateway-signature';
import { verifyGatewayHeaders } from '../../src/platform/gateway-auth';

const NOW = Date.parse('2026-12-11T10:00:00.000Z');
const PATH = '/accounts?limit=5';
const headers = signedHeaders({ path: PATH, timestamp: new Date(NOW).toISOString(), requestId: 'r-1' });
const verify = (changed: object = {}, { method = 'GET', path = PATH, secret = 'test-secret', now = NOW } = {}) =>
  verifyGatewayHeaders({ ...headers, ...changed }, method, path, secret, 30, now);

describe('gateway signature', () => {
  it('is the same in the gateway and in this service', () => {
    const input = { timestamp: 't', requestId: 'r1', method: 'post', pathWithQuery: '/a?b=1', userId: 'u', email: 'e', role: 'admin', contentLength: '12' };
    assert.equal(signGatewayRequest('s', input), gatewaySign('s', input));
  });
});

describe('verifyGatewayHeaders', () => {
  it('says who the user is', () => {
    assert.deepEqual(verify(), { userId: 'user-1', email: 'user-1@example.test', role: 'member', requestId: 'r-1' });
  });

  it('says nobody for a request without a signature', () => {
    assert.equal(verifyGatewayHeaders({}, 'GET', '/accounts', 'test-secret', 30, NOW), null);
  });

  it('refuses changed, incomplete and old requests', () => {
    const cases: [name: string, attempt: () => unknown, code: string][] = [
      ['other address', () => verify({}, { path: '/accounts?limit=500' }), 'GATEWAY_SIGNATURE_INVALID'],
      ['other method', () => verify({}, { method: 'DELETE' }), 'GATEWAY_SIGNATURE_INVALID'],
      ['other user', () => verify({ 'x-user-id': 'someone-else' }), 'GATEWAY_SIGNATURE_INVALID'],
      ['other role', () => verify({ 'x-user-role': 'admin' }), 'GATEWAY_SIGNATURE_INVALID'],
      ['other secret', () => verify({}, { secret: 'other' }), 'GATEWAY_SIGNATURE_INVALID'],
      ['no request id', () => verify({ 'x-request-id': '' }), 'GATEWAY_HEADERS_MISSING'],
      ['too old', () => verify({}, { now: NOW + 31_000 }), 'GATEWAY_EXPIRED'],
    ];
    for (const [name, attempt, code] of cases) {
      assert.throws(attempt, (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === code, name);
    }
  });
});
