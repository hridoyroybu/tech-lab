import { TestScale } from '../support/test-scale';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Producer } from 'kafkajs';
import { parseEnvelope, paymentFact } from '../../src/domains/events/envelope';
import { catalog } from '../../src/platform/db';
import { applyFact, CONSUMER_NAME } from '../../src/roles/consumer';
import { relayNode } from '../../src/roles/relay';

let scale: TestScale, user: ReturnType<TestScale['user']>, account: string;
before(async () => { scale = await TestScale.start(); });
after(() => scale.stop());
beforeEach(async () => { user = scale.user(); account = await user.openAccount(); });

describe('payment events', () => {
  /** Stands in for Kafka. */
  function fakeKafka({ down = false } = {}) {
    const sent: { key: string; value: string }[] = [];
    const send = async ({ messages }: { messages: typeof sent }) => { if (down) throw new Error('broker down'); sent.push(...messages); return []; };
    return { sent, producer: { send } as unknown as Producer };
  }
  const relay = async (producer: Producer) => (await relayNode(0, producer)) + (await relayNode(1, producer));
  const waiting = async () => (await user.get('/admin/pipeline')).body.outboxBacklog;

  it('are kept while Kafka is down, and sent once when it is back', async () => {
    await relay(fakeKafka().producer); // start with nothing waiting
    await user.pay(account, 500);

    await assert.rejects(relay(fakeKafka({ down: true }).producer), /broker down/);
    assert.equal(await waiting(), 2);

    const kafka = fakeKafka();
    assert.equal(await relay(kafka.producer), 2);
    assert.deepEqual(kafka.sent.map(m => JSON.parse(m.value).event_type), ['payment.processing', 'payment.succeeded']);
    assert.ok(kafka.sent.every(m => m.key === account));
    assert.deepEqual([await relay(kafka.producer), await waiting()], [0, 0]);
  });

  it('are counted once, even when they arrive twice', async () => {
    await catalog().query('INSERT INTO consumer_counters (consumer) VALUES ($1) ON CONFLICT DO NOTHING', [CONSUMER_NAME]);
    await user.pay(account, 1234);
    const kafka = fakeKafka();
    await relay(kafka.producer);
    const events = kafka.sent.map(m => parseEnvelope(m.value)).filter(e => e.payload['account_id'] === account);
    const succeeded = events.find(e => e.event_type === 'payment.succeeded')!;

    assert.equal(await applyFact(succeeded.event_id, paymentFact(succeeded)), true);
    assert.equal(await applyFact(succeeded.event_id, paymentFact(succeeded)), false);

    const { projection, consumers } = (await user.get('/admin/pipeline')).body;
    assert.deepEqual([projection[0].transitions, projection[0].amount_minor], [1, 1234]);
    assert.deepEqual([consumers[0].processed, consumers[0].duplicates], [1, 1]);
  });
});

describe('account summary cache', () => {
  const summary = () => user.get(`/accounts/${account}/summary`);

  it('is slow once and then fast', async () => {
    assert.notEqual((await summary()).headers.get('x-cache'), 'HIT');
    assert.equal((await summary()).headers.get('x-cache'), 'HIT');
  });

  it('ten people asking at once cost one database query', async () => {
    const loads = async () => (await user.get('/admin/cache')).body.stats.db_loads;
    const before = await loads();
    await Promise.all(Array.from({ length: 10 }, summary));
    assert.equal(await loads(), before + 1);
  });

  it('is never old after a payment', async () => {
    await summary();
    await user.pay(account, 300);
    assert.equal(Number((await summary()).body.balance_minor), 300);
  });
});
