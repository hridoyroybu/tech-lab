import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { AddressInfo } from 'net';
import express from 'express';
import { createSignedProxy } from '../src/routes/signed-proxy';
import { signGatewayRequest } from '../src/lib/gateway-signature';

interface Seen { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }

function listen(server: http.Server): Promise<string> {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  }));
}

test('signed proxy forwards identity + valid HMAC v2 and strips Authorization', async () => {
  let seen: Seen | null = null;
  const upstream = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      seen = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, body };
      res.writeHead(201, { 'content-type': 'application/json', 'x-served-by': 'api1' });
      res.end('{"ok":true}');
    });
  });
  const upstreamUrl = await listen(upstream);

  const app = express();
  app.use((req, _res, next) => {
    (req as unknown as { user: Record<string, string> }).user = { sub: 'user-1', email: 'u@example.test', 'custom:role': 'admin' };
    next();
  });
  app.use('/scale', createSignedProxy({
    service: 'test', target: () => upstreamUrl, secret: () => 'test-secret', forwardHeaders: ['x-chaos'],
  }));
  const gateway = http.createServer(app);
  const gatewayUrl = await listen(gateway);

  try {
    const body = JSON.stringify({ amount_minor: 100, currency: 'USD' });
    const res = await fetch(`${gatewayUrl}/scale/accounts/a1/payments?x=1`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer secret-token', 'idempotency-key': 'key-12345678', 'x-chaos': 'crash-after-psp', 'x-user-id': 'spoofed' },
      body,
    });
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('x-served-by'), 'api1');
    assert.ok(seen, 'upstream was called');
    const s = seen as Seen;
    assert.equal(s.url, '/accounts/a1/payments?x=1', 'mount prefix stripped, query kept');
    assert.equal(s.body, body);
    assert.equal(s.headers['authorization'], undefined, 'client token not forwarded');
    assert.equal(s.headers['x-user-id'], 'user-1', 'identity from req.user, not the client header');
    assert.equal(s.headers['idempotency-key'], 'key-12345678');
    assert.equal(s.headers['x-chaos'], 'crash-after-psp');
    const expected = signGatewayRequest('test-secret', {
      timestamp: String(s.headers['x-gateway-timestamp']),
      requestId: String(s.headers['x-request-id']),
      method: 'POST', pathWithQuery: s.url, userId: 'user-1', email: 'u@example.test', role: 'admin',
      contentLength: String(Buffer.byteLength(body)),
    });
    assert.equal(s.headers['x-gateway-hmac'], expected);
    assert.equal(res.headers.get('x-request-id'), s.headers['x-request-id']);
  } finally {
    gateway.close();
    upstream.close();
  }
});

test('signed proxy returns 503 when the secret is not configured and 502 when upstream is down', async () => {
  const app = express();
  app.use('/off', createSignedProxy({ service: 'off', target: () => 'http://127.0.0.1:9', secret: () => null }));
  app.use('/down', createSignedProxy({ service: 'down', target: () => 'http://127.0.0.1:9', secret: () => 's' }));
  const gateway = http.createServer(app);
  const url = await listen(gateway);
  try {
    assert.equal((await fetch(`${url}/off/x`)).status, 503);
    assert.equal((await fetch(`${url}/down/x`)).status, 502);
  } finally {
    gateway.close();
  }
});
