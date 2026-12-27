import '../support/env';
import { signedHeaders } from '../support/gateway';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request, Response } from 'express';
import * as gateway from '../../../backend/src/lib/gateway-signature';
import * as hub from '../../src/lib/gateway-signature';
import { gatewayGuard } from '../../src/middleware/gateway-guard';

const input: hub.GatewaySignatureInput = {
  timestamp: '2026-12-11T10:00:00.000Z', requestId: 'r-1', method: 'get', pathWithQuery: '/jobs?limit=10&offset=0',
  userId: 'cognito-sub-1', email: 'ada@example.com', role: 'member', contentLength: '',
};

describe('gateway signature', () => {
  it('has a fixed format', () => {
    assert.equal(hub.canonicalGatewayString(input),
      'v2\n2026-12-11T10:00:00.000Z\nr-1\nGET\n/jobs?limit=10&offset=0\ncognito-sub-1\nada@example.com\nmember\n');
  });

  it('is the same in the gateway and in this service', () => {
    assert.equal(gateway.signGatewayRequest('s', input), hub.signGatewayRequest('s', input));
  });

  it('changes when anything that matters changes', () => {
    const signature = hub.signGatewayRequest('s', input);
    for (const change of [{ pathWithQuery: '/jobs?limit=9' }, { userId: 'x' }, { role: 'owner' }, { email: 'x' }, { contentLength: '10' }]) {
      assert.notEqual(hub.signGatewayRequest('s', { ...input, ...change }), signature, JSON.stringify(change));
    }
  });

  it('is compared exactly', () => {
    const signature = hub.signGatewayRequest('s', input);
    assert.equal(hub.signaturesMatch(signature, signature), true);
    assert.equal(hub.signaturesMatch(signature.slice(0, -1), signature), false);
    assert.equal(hub.signaturesMatch('', signature), false);
  });
});

describe('gatewayGuard', () => {
  /** Runs the check and returns why it was refused. */
  async function refusal(headers: Record<string, string>, originalUrl = '/jobs'): Promise<string> {
    const req = { headers, method: 'GET', originalUrl, path: '/jobs' } as unknown as Request;
    let error: any;
    await gatewayGuard(req, {} as Response, (err?: unknown) => { error = err; });
    assert.equal(error?.statusCode, 403);
    return error.message;
  }

  it('refuses requests that did not come through the gateway', async () => {
    assert.match(await refusal({}), /Direct access denied/);
  });

  it('refuses old requests', async () => {
    assert.match(await refusal(signedHeaders({ timestamp: new Date(Date.now() - 120_000).toISOString() })), /expired/);
  });

  it('refuses a changed user or address', async () => {
    assert.match(await refusal({ ...signedHeaders(), 'x-user-id': 'attacker' }), /signature/);
    assert.match(await refusal(signedHeaders(), '/jobs?limit=999999'), /signature/);
  });
});
