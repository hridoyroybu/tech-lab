/**
 * Integration test for the Redis token bucket. Needs a Redis on
 * 127.0.0.1:6379 (e.g. `make dev` / `docker compose up -d redis`); skips
 * itself when none is reachable, so `npm test` still works without Docker.
 * Uses throwaway keys and deletes them afterwards.
 */
process.env['REDIS_URL'] = process.env['TEST_REDIS_URL'] ?? 'redis://127.0.0.1:6379';

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';

function redisReachable(): Promise<boolean> {
  const url = new URL(process.env['REDIS_URL']!);
  return new Promise(resolve => {
    const socket = net.connect(Number(url.port || 6379), url.hostname);
    const done = (ok: boolean) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(300, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

interface Outcome { status: number | 'next'; headers: Record<string, string> }

async function hit(mw: (req: Request, res: Response, next: NextFunction) => Promise<void>, userId: string): Promise<Outcome> {
  const headers: Record<string, string> = {};
  let status: number | 'next' = 'next';
  const res = {
    set(k: string, v: string) { headers[k] = v; return res; },
    status(code: number) { status = code; return res; },
    json() { return res; },
  } as unknown as Response;
  await mw({ user: { sub: userId } } as unknown as Request, res, () => { status = 'next'; });
  return { status, headers };
}

test('token bucket: concurrent burst allows exactly the limit, then 429 with Retry-After', async (t) => {
  if (!(await redisReachable())) {
    t.skip('Redis not reachable on ' + process.env['REDIS_URL']);
    return;
  }
  const { prodRateLimit } = await import('../src/middleware/prod-rate-limit');
  const { getRedisClient } = await import('../src/lib/redis');
  after(async () => { await getRedisClient().quit(); });

  const user = `rl-test-${Date.now()}`;
  const key = `ratelimit:prod:${user}`;
  try {
    const mw = prodRateLimit(5, 60);
    // Fired concurrently: a non-atomic limiter would let more than 5 through.
    const results = await Promise.all(Array.from({ length: 8 }, () => hit(mw, user)));
    const allowed = results.filter(r => r.status === 'next');
    const limited = results.filter(r => r.status === 429);

    assert.equal(allowed.length, 5);
    assert.equal(limited.length, 3);
    assert.equal(limited[0]!.headers['RateLimit-Remaining'], '0');
    assert.equal(limited[0]!.headers['RateLimit-Limit'], '5');
    // 5 per 60 s → one token every 12 s.
    const retryAfter = Number(limited[0]!.headers['Retry-After']);
    assert.ok(retryAfter >= 1 && retryAfter <= 12, `Retry-After ${retryAfter}`);

    // Key expires on its own once the bucket would be full again
    // (≤ 60 s, plus the script's 1 s safety margin).
    const ttl = await getRedisClient().pttl(key);
    assert.ok(ttl > 0 && ttl <= 61_000, `pttl ${ttl}`);
  } finally {
    await getRedisClient().del(key);
  }
});
