import { api } from '../support/app';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import express from 'express';
import request from 'supertest';
import webpush from 'web-push';
import { metricsMiddleware } from '../../src/middleware/metrics.middleware';
import { metricsRouter } from '../../src/routes/metrics.routes';
import { pushRouter } from '../../src/routes/push.routes';
import { sseRouter } from '../../src/routes/sse.routes';

afterEach(() => mock.restoreAll());

describe('server-sent events', () => {
  /** Reads a stream until this text arrives, then closes the connection. */
  async function readUntil(path: string, text: string): Promise<{ type: string; content: string }> {
    const app = express().use('/sse', sseRouter);
    const server = app.listen(0);
    const stop = new AbortController();
    try {
      const { port } = server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${port}${path}`, { signal: stop.signal });
      let content = '';
      for await (const chunk of res.body!) {
        content += Buffer.from(chunk).toString();
        if (content.includes(text)) break;
      }
      return { type: res.headers.get('content-type')!, content };
    } finally {
      stop.abort();
      server.closeAllConnections();
      server.close();
    }
  }

  it('sends numbers as a stream, and tells the browser when to reconnect', async () => {
    const { type, content } = await readUntil('/sse/live-stats', 'data:');
    assert.equal(type, 'text/event-stream');
    assert.match(content, /^retry: 3000\n\n/);
    const { cpu, memory } = JSON.parse(/data: (.*)\n/.exec(content)![1]!);
    for (const n of [cpu, memory]) assert.ok(n >= 10 && n <= 90, `${n}`);
  });

  it('gives events a name', async () => {
    const { content } = await readUntil('/sse/countdown', 'data:');
    assert.match(content, /event: tick\ndata: {"count":10}/);
  });
});

describe('metrics', () => {
  it('counts requests per route, with ids taken out of the address', async () => {
    const app = express().use(metricsMiddleware).use('/metrics', metricsRouter);
    app.get('/orders/:id', (req, res) => { res.status(req.params.id === '404' ? 404 : 200).end(); });
    const http = request(app);

    for (const id of ['1', '2', '404']) await http.get(`/orders/${id}`);
    await http.get('/metrics/snapshot');
    const { body } = await http.get('/metrics/snapshot');

    assert.equal(body.totalRequests, 3, 'reading the metrics is not counted');
    assert.deepEqual(body.statusBreakdown, { '2xx': 2, '3xx': 0, '4xx': 1, '5xx': 0 });
    assert.equal(body.topRoutes[0].path, 'GET /orders/:id');
    assert.equal(body.last60s.errorCount, 1);
    assert.equal(body.timeline.length, 60);
  });
});

describe('push messages', () => {
  const http = api({ '/push': pushRouter });
  const subscribe = (name: string) => http.post('/push/subscribe').send({ endpoint: `https://push.example.test/${name}`, keys: {} });

  it('needs a subscriber, a title and a text', async () => {
    assert.equal((await http.post('/push/subscribe').send({})).status, 400);
    assert.equal((await http.post('/push/send').send({ title: 'Hi' })).status, 400);
    assert.match((await http.post('/push/send').send({ title: 'Hi', body: 'x' })).body.error, /No active subscribers/);
  });

  it('sends to everyone and forgets browsers that are gone', async () => {
    await subscribe('here');
    await subscribe('here'); // the same browser again is still one subscriber
    await subscribe('gone');
    mock.method(webpush, 'sendNotification', async (s: { endpoint: string }) => {
      if (s.endpoint.endsWith('gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
    });

    const { body } = await http.post('/push/send').send({ title: 'Hi', body: 'There' });

    assert.deepEqual(body, { sent: 1, failed: 0, removed: 1, total: 1 });
    await http.delete('/push/unsubscribe').send({ endpoint: 'https://push.example.test/here' });
    assert.equal((await http.get('/push/status')).body.subscribers, 0);
  });
});
