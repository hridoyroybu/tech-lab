import { api } from '../support/app';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { corsDemoRouter } from '../../src/routes/cors-demo.routes';
import { httpCacheRouter } from '../../src/routes/http-cache.routes';
import { httpDemoRouter } from '../../src/routes/http-demo.routes';
import { serverSecurityRouter } from '../../src/routes/server-security.routes';

const http = api({ '/cache': httpCacheRouter, '/status': httpDemoRouter, '/cors': corsDemoRouter, '/security': serverSecurityRouter });

describe('HTTP cache lab', () => {
  it('sends the header that belongs to each choice', async () => {
    const header = async (directive: string) => (await http.get(`/cache/cache-control?directive=${directive}`)).headers['cache-control'];
    assert.equal(await header('no-store'), 'no-store');
    assert.equal(await header('private'), 'private, max-age=60');
    assert.equal(await header('swr'), 'public, max-age=10, stale-while-revalidate=30');
    assert.equal(await header('something-else'), 'public, max-age=30');
  });

  it('ETag: answers 304 until the content changes', async () => {
    const { etag } = (await http.get('/cache/etag')).headers;
    assert.equal((await http.get('/cache/etag').set('If-None-Match', etag!)).status, 304);

    await http.post('/cache/etag/update');

    const changed = await http.get('/cache/etag').set('If-None-Match', etag!);
    assert.equal(changed.status, 200);
    assert.notEqual(changed.headers['etag'], etag);
  });

  it('Last-Modified: answers 304 when the copy is new enough', async () => {
    const since = (date: string) => http.get('/cache/last-modified').set('If-Modified-Since', new Date(date).toUTCString());
    assert.equal((await since('2100-01-01')).status, 304);
    assert.equal((await since('2000-01-01')).status, 200);
  });
});

describe('HTTP status lab', () => {
  it('every button gives the status on its label', async () => {
    for (const status of [200, 204, 301, 302, 400, 401, 403, 404, 422, 429, 500, 503]) {
      assert.equal((await http.get(`/status/${status}`).redirects(0)).status, status);
    }
    assert.equal((await http.post('/status/201').send({ name: 'x' })).status, 201);
  });

  it('adds the header a client needs for the next step', async () => {
    assert.equal((await http.get('/status/301').redirects(0)).headers['location'], '/api/http-demo/200');
    assert.match((await http.get('/status/401')).headers['www-authenticate']!, /^Bearer/);
    assert.equal((await http.get('/status/429')).headers['retry-after'], '60');
  });

  it('echo returns what was sent', async () => {
    const { body } = await http.post('/status/echo?page=2').send({ hello: 'world' });
    assert.equal(body.method, 'POST');
    assert.deepEqual([body.query, body.body], [{ page: '2' }, { hello: 'world' }]);
  });
});

describe('CORS lab', () => {
  const allowed = async (path: string) => {
    const { headers } = await http.get(`/cors/${path}`).set('Origin', 'http://localhost:4200');
    return [headers['access-control-allow-origin'], headers['access-control-allow-credentials']];
  };

  it('open: every website may read it, without cookies', async () => {
    assert.deepEqual(await allowed('open'), ['*', undefined]);
  });

  it('restricted: no permission is sent, so the browser blocks it', async () => {
    assert.deepEqual(await allowed('restricted'), [undefined, undefined]);
  });

  it('credentialed: one exact website, with cookies', async () => {
    assert.deepEqual(await allowed('credentialed'), ['http://localhost:4200', 'true']);
    assert.equal((await http.options('/cors/credentialed').set('Origin', 'http://localhost:4200')).status, 204);
  });
});

describe('server security lab', () => {
  it('the bad error tells an attacker everything, the good one nothing', async () => {
    const bad = JSON.stringify((await http.get('/security/bad-error')).body);
    const good = JSON.stringify((await http.get('/security/good-error')).body);
    for (const secret of ['10.0.0.5', 'SELECT', 'stack']) {
      assert.ok(bad.includes(secret), secret);
      assert.ok(!good.includes(secret), secret);
    }
  });
});
