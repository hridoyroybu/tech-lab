import { USER } from '../support/app';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { signGatewayRequest } from '../../src/lib/gateway-signature';
import { createSignedProxy } from '../../src/routes/signed-proxy';

interface Seen { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }

const listen = (server: http.Server) => new Promise<string>(resolve => server.listen(0, '127.0.0.1', () => {
  resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}));

describe('signed proxy', () => {
  let gateway: http.Server, service: http.Server, gatewayUrl: string, seen: Seen;

  before(async () => {
    service = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        seen = { method: req.method!, url: req.url!, headers: req.headers, body };
        res.writeHead(201, { 'content-type': 'application/json', 'x-served-by': 'api1' });
        res.end('{"ok":true}');
      });
    });
    const serviceUrl = await listen(service);

    const app = express();
    app.use((req, _res, next) => { req.user = { ...USER, 'custom:role': 'admin' }; next(); });
    app.use('/scale', createSignedProxy({ service: 'test', target: () => serviceUrl, secret: () => 'test-secret', forwardHeaders: ['x-chaos'] }));
    app.use('/no-secret', createSignedProxy({ service: 'off', target: () => serviceUrl, secret: () => null }));
    app.use('/down', createSignedProxy({ service: 'down', target: () => 'http://127.0.0.1:9', secret: () => 's' }));
    gateway = http.createServer(app);
    gatewayUrl = await listen(gateway);
  });
  after(() => { gateway.close(); service.close(); });

  const body = JSON.stringify({ amount_minor: 100, currency: 'USD' });
  const pay = () => fetch(`${gatewayUrl}/scale/accounts/a1/payments?x=1`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json', authorization: 'Bearer secret-token', 'x-user-id': 'someone-else',
      'idempotency-key': 'key-12345678', 'x-chaos': 'crash-after-psp',
    },
    body,
  });

  it('passes the request on without the mount prefix, and the answer back', async () => {
    const res = await pay();

    assert.equal(res.status, 201);
    assert.equal(res.headers.get('x-served-by'), 'api1');
    assert.deepEqual([seen.method, seen.url, seen.body], ['POST', '/accounts/a1/payments?x=1', body]);
    assert.equal(seen.headers['idempotency-key'], 'key-12345678');
    assert.equal(seen.headers['x-chaos'], 'crash-after-psp');
  });

  it('says who the user is, and never passes on the token or a faked identity', async () => {
    await pay();

    assert.equal(seen.headers['x-user-id'], USER.sub);
    assert.equal(seen.headers['authorization'], undefined);
  });

  it('signs the request, so the service can trust it', async () => {
    const res = await pay();

    assert.equal(seen.headers['x-gateway-hmac'], signGatewayRequest('test-secret', {
      timestamp: String(seen.headers['x-gateway-timestamp']),
      requestId: String(seen.headers['x-request-id']),
      method: 'POST', pathWithQuery: seen.url, userId: USER.sub, email: USER.email, role: 'admin',
      contentLength: String(Buffer.byteLength(body)),
    }));
    assert.equal(res.headers.get('x-request-id'), seen.headers['x-request-id']);
  });

  it('answers 503 without a secret, and 502 when the service is down', async () => {
    assert.equal((await fetch(`${gatewayUrl}/no-secret/x`)).status, 503);
    assert.equal((await fetch(`${gatewayUrl}/down/x`)).status, 502);
  });
});
