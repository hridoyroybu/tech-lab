import { api } from '../support/app';
import { redisUrl, requireStack } from '../../../test-support/stack';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import Redis from 'ioredis';
import { getRedisClient } from '../../src/lib/redis';
import { concurrencyRouter } from '../../src/routes/concurrency.routes';
import { PUBSUB_CHANNEL, redisRouter } from '../../src/routes/redis.routes';

const http = api({ '/redis': redisRouter, '/concurrency': concurrencyRouter });

before(requireStack);
beforeEach(() => getRedisClient().flushdb());
after(() => getRedisClient().quit());

describe('Redis lab', () => {
  it('stores, reads and deletes a value with an end time', async () => {
    await http.post('/redis/set').send({ key: 'greeting', value: 'hello', ttl: 60 });

    const { body } = await http.get('/redis/get/greeting');
    assert.equal(body.value, 'hello');
    assert.ok(body.ttl > 0 && body.ttl <= 60);
    assert.deepEqual((await http.get('/redis/keys')).body.entries.map((e: { key: string }) => e.key), ['greeting']);

    assert.equal((await http.delete('/redis/del/greeting')).body.deleted, 1);
    assert.equal((await http.get('/redis/get/greeting')).body.value, null);
  });

  it('refuses a value without a key', async () => {
    assert.equal((await http.post('/redis/set').send({ value: 'x' })).status, 400);
  });

  it('cache: the first request is slow, the second one gets the saved answer', async () => {
    const first = (await http.get('/redis/cache/slow-data')).body;
    const second = (await http.get('/redis/cache/slow-data')).body;

    assert.deepEqual([first.cacheHit, second.cacheHit], [false, true]);
    assert.deepEqual(second.data, first.data);
  });

  it('pub/sub: a listener gets the message', async () => {
    const listener = new Redis(redisUrl('backend'));
    try {
      const message = new Promise<string>(resolve => listener.on('message', (_channel, text) => resolve(text)));
      await listener.subscribe(PUBSUB_CHANNEL);

      const { body } = await http.post('/redis/publish').send({ message: 'hi' });

      assert.equal(body.receivers, 1);
      assert.equal(JSON.parse(await message).message, 'hi');
    } finally {
      listener.disconnect();
    }
  });
});

describe('concurrency lab: three withdrawals of 100 at the same moment, starting with 1000', () => {
  beforeEach(() => http.post('/concurrency/reset'));

  async function withdrawThreeTimes(mode: string) {
    const answers = await Promise.all([1, 2, 3].map(() => http.post(`/concurrency/${mode}`).send({ amount: 100 })));
    return { answers, balance: (await http.get('/concurrency/state')).body.balance };
  }

  it('without protection, two of them are lost', async () => {
    assert.equal((await withdrawThreeTimes('race')).balance, 900);
  });

  it('with a lock, they wait for each other', async () => {
    assert.equal((await withdrawThreeTimes('locked')).balance, 700);
  });

  it('with a version number, the losers try again', async () => {
    const { answers, balance } = await withdrawThreeTimes('optimistic');
    assert.equal(balance, 700);
    assert.ok(answers.some(a => a.body.retries > 0));
  });
});
