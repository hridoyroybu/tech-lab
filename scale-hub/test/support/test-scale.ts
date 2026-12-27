import { TEST_DBS } from './env';
import { FakePsp } from './fake-psp';
import { signedHeaders } from './gateway';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Redis from 'ioredis';
import { Client } from 'pg';
import { freshDatabases, redisUrl } from '../../../test-support/stack';
import { config } from '../../src/config';
import { closeCache } from '../../src/domains/cache/account-cache';
import { closePools } from '../../src/platform/db';
import { migrateAll } from '../../src/platform/migrate';
import { shardRouter } from '../../src/platform/shard-router';
import { buildApp } from '../../src/roles/api';

export interface Answer { status: number; headers: Headers; body: any }

/** The real API with two empty shards and the fake payment company, started inside the test. */
export class TestScale {
  private constructor(private readonly server: Server, readonly psp: FakePsp) {}

  static async start(): Promise<TestScale> {
    await freshDatabases(Client, ...TEST_DBS);
    const redis = new Redis(redisUrl('scale-hub'));
    await redis.flushdb();
    redis.disconnect();
    const psp = await FakePsp.start();
    config.PSP_URL = psp.url;
    await migrateAll();
    await shardRouter.load();
    const server = buildApp().listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    return new TestScale(server, psp);
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise(r => this.server.close(r));
    await this.psp.stop();
    shardRouter.stop();
    await closeCache();
    await closePools();
  }

  /** A user of the lab. Without a name: somebody new, who has no accounts yet. */
  user(userId: string = randomUUID()) {
    const send = (method: string, path: string, data?: object, headers: Record<string, string> = {}) => {
      const body = data && JSON.stringify(data);
      const contentLength = body ? String(Buffer.byteLength(body)) : '';
      return this.request(method, path, { ...signedHeaders({ method, path, userId, contentLength }), ...(body && { 'content-type': 'application/json' }), ...headers }, body);
    };
    return {
      get: (path: string) => send('GET', path),
      post: (path: string, data: object = {}, headers?: Record<string, string>) => send('POST', path, data, headers),
      openAccount: async (currency = 'USD') => {
        const res = await send('POST', '/accounts', { currency });
        assert.equal(res.status, 201);
        return res.body.account_id as string;
      },
      pay: (accountId: string, amount: number, { key = randomUUID() as string, currency = 'USD' } = {}) =>
        send('POST', `/accounts/${accountId}/payments`, { amount_minor: amount, currency }, { 'idempotency-key': key }),
      balance: async (accountId: string) => Number((await send('GET', `/accounts/${accountId}`)).body.balance_minor),
    };
  }

  async request(method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Answer> {
    const res = await fetch(`http://127.0.0.1:${(this.server.address() as AddressInfo).port}${path}`, { method, headers, body });
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => undefined) };
  }

  /** The books of all shards must be right, and agree with what the payment company charged. */
  async assertBooksAreRight(): Promise<void> {
    const { body } = await this.user().get('/admin/invariants');
    assert.deepEqual(body.violations, []);
    assert.equal(body.pspMatchesCredited, true, 'charged and credited amounts are the same');
  }
}
