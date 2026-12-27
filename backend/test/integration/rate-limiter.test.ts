import { api } from '../support/app';
import { requireStack } from '../../../test-support/stack';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { getRedisClient } from '../../src/lib/redis';
import { prodRateLimit } from '../../src/middleware/prod-rate-limit';

describe('rate limit of the gateway', () => {
  before(async () => { await requireStack(); await getRedisClient().flushdb(); });
  after(() => getRedisClient().quit());

  it('lets exactly the limit through, even when all requests come at once', async () => {
    const http = api({ '/': (req, res, next) => { void prodRateLimit(5, 60)(req, res, next).catch(next); }, '/ok': (_req, res) => { res.end(); } });

    const answers = await Promise.all(Array.from({ length: 8 }, () => http.get('/ok')));
    const refused = answers.filter(a => a.status === 429);

    assert.equal(answers.filter(a => a.status === 200).length, 5);
    assert.equal(refused.length, 3);
    const { 'ratelimit-limit': limit, 'ratelimit-remaining': remaining, 'retry-after': retryAfter } = refused[0]!.headers;
    assert.deepEqual([limit, remaining], ['5', '0']);
    assert.ok(Number(retryAfter) >= 1 && Number(retryAfter) <= 12, `one new request every 12 seconds, got ${retryAfter}`);
  });

  it('cleans up after itself', async () => {
    const [key] = await getRedisClient().keys('ratelimit:*');
    const ttl = await getRedisClient().pttl(key!);
    assert.ok(ttl > 0 && ttl <= 61_000, `${ttl} ms`);
  });
});
