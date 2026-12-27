import '../support/env';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type OutboxRow, parseEnvelope, paymentFact, PoisonMessageError, toMessage } from '../../src/domains/events/envelope';

const row: OutboxRow = {
  id: '42',
  event_id: '0193b1c2-7d3e-7a00-8000-000000000001',
  aggregate_type: 'payment',
  aggregate_id: '0193b1c2-7d3e-7a00-8000-0000000000aa',
  event_type: 'payment.succeeded',
  payload: {
    payment_id: '0193b1c2-7d3e-7a00-8000-0000000000aa', account_id: '0193b1c2-7d3e-7a00-8000-0000000000bb',
    amount_minor: '1500', currency: 'USD', from_status: 'PROCESSING', to_status: 'SUCCEEDED', reason: 'psp',
  },
  created_at: new Date('2026-12-11T23:59:59.500Z'),
};
const good = () => JSON.parse(toMessage(row, 0).value);

describe('payment events', () => {
  it('survive being sent and read again', () => {
    const message = toMessage(row, 1);
    const event = parseEnvelope(Buffer.from(message.value));

    assert.equal(message.headers['event_id'], row.event_id);
    assert.deepEqual([event.event_id, event.source_node], [row.event_id, 1]);
    assert.deepEqual(paymentFact(event), { day: '2026-12-11', currency: 'USD', status: 'SUCCEEDED', amountMinor: 1500 });
  });

  it('use the account as key, so events of one account stay in order', () => {
    assert.equal(toMessage(row, 1).key, row.payload['account_id']);
    assert.equal(toMessage({ ...row, payload: {} }, 1).key, row.aggregate_id);
  });

  it('are refused when the message is broken', () => {
    const broken: [name: string, value: string | null][] = [
      ['nothing', null], ['empty', ''], ['not JSON', 'hello'], ['a list', '[]'],
      ...[{ event_id: 'x' }, { event_type: '' }, { occurred_at: 'yesterday' }, { payload: null }]
        .map((change): [string, string] => [JSON.stringify(change), JSON.stringify({ ...good(), ...change })]),
    ];
    for (const [name, value] of broken) assert.throws(() => parseEnvelope(value), PoisonMessageError, name);
  });

  it('are refused when the payment in it makes no sense', () => {
    for (const change of [{ to_status: 'PAID' }, { currency: 'usd' }, { amount_minor: -1 }, { amount_minor: 'abc' }, { amount_minor: 1.5 }]) {
      assert.throws(() => paymentFact({ ...good(), payload: { ...row.payload, ...change } }), PoisonMessageError, JSON.stringify(change));
    }
  });
});
