import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OutboxRow, parseEnvelope, paymentFact, PoisonMessageError, toMessage } from '../src/domains/events/envelope';

const row: OutboxRow = {
  id: '42',
  event_id: '0193b1c2-7d3e-7a00-8000-000000000001',
  aggregate_type: 'payment',
  aggregate_id: '0193b1c2-7d3e-7a00-8000-0000000000aa',
  event_type: 'payment.succeeded',
  payload: {
    payment_id: '0193b1c2-7d3e-7a00-8000-0000000000aa',
    account_id: '0193b1c2-7d3e-7a00-8000-0000000000bb',
    amount_minor: '1500', currency: 'USD', from_status: 'PROCESSING', to_status: 'SUCCEEDED', reason: 'psp',
  },
  created_at: new Date('2026-12-11T23:59:59.500Z'),
};

test('toMessage keys by account id and round-trips through parseEnvelope', () => {
  const m = toMessage(row, 1);
  assert.equal(m.key, row.payload['account_id']);
  assert.equal(m.headers['event_id'], row.event_id);
  const e = parseEnvelope(Buffer.from(m.value));
  assert.equal(e.event_id, row.event_id);
  assert.equal(e.source_node, 1);
  assert.deepEqual(paymentFact(e), { day: '2026-12-11', currency: 'USD', status: 'SUCCEEDED', amountMinor: 1500 });
});

test('toMessage falls back to aggregate id when payload has no account id', () => {
  assert.equal(toMessage({ ...row, payload: {} }, 0).key, row.aggregate_id);
});

test('poison messages are rejected with PoisonMessageError', () => {
  const good = JSON.parse(toMessage(row, 0).value);
  const cases: Array<[string, unknown]> = [
    ['empty', ''],
    ['not json', 'hello'],
    ['array', '[]'],
    ['bad event_id', JSON.stringify({ ...good, event_id: 'x' })],
    ['no event_type', JSON.stringify({ ...good, event_type: '' })],
    ['bad date', JSON.stringify({ ...good, occurred_at: 'yesterday' })],
    ['no payload', JSON.stringify({ ...good, payload: null })],
  ];
  for (const [name, value] of cases) {
    assert.throws(() => parseEnvelope(value as string), PoisonMessageError, name);
  }
  assert.throws(() => parseEnvelope(null), PoisonMessageError);
});

test('paymentFact validates the payment payload', () => {
  const e = parseEnvelope(toMessage(row, 0).value);
  const bad: Array<Record<string, unknown>> = [
    { to_status: 'PAID' },
    { currency: 'usd' },
    { amount_minor: -1 },
    { amount_minor: 'abc' },
    { amount_minor: 1.5 },
  ];
  for (const patch of bad) {
    assert.throws(() => paymentFact({ ...e, payload: { ...e.payload, ...patch } }), PoisonMessageError, JSON.stringify(patch));
  }
});
