import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logicalShardFor } from '../src/platform/shard-router';
import { uuidv7, isUuid } from '../src/lib/uuid';
import { canTransition, isTerminal, sourcesOf } from '../src/domains/payments/state';
import { requestHash } from '../src/domains/payments/payment.service';

test('logicalShardFor is deterministic and in range', () => {
  const id = '0190f1e2-1234-7abc-8def-0123456789ab';
  assert.equal(logicalShardFor(id), logicalShardFor(id));
  for (let i = 0; i < 1000; i++) {
    const s = logicalShardFor(uuidv7());
    assert.ok(Number.isInteger(s) && s >= 0 && s < 64);
  }
});

test('logicalShardFor spreads keys evenly (UUIDv7 keys share time prefixes)', () => {
  const counts = new Array(64).fill(0);
  const n = 64_000;
  for (let i = 0; i < n; i++) counts[logicalShardFor(uuidv7())]++;
  // Expected 1000 per shard; allow ±20 % (a bad hash on time-ordered ids would be far off).
  for (const c of counts) assert.ok(c > 800 && c < 1200, `shard count ${c}`);
});

test('uuidv7: valid, version 7, time-ordered', () => {
  const a = uuidv7(1_700_000_000_000);
  const b = uuidv7(1_700_000_000_001);
  assert.ok(isUuid(a) && isUuid(b));
  assert.equal(a[14], '7');
  assert.ok(a < b, 'later timestamp sorts later');
  assert.equal(a.slice(0, 13), '018bcfe5-6800');
});

test('payment state machine: terminal states and allowed moves', () => {
  assert.ok(canTransition('PROCESSING', 'SUCCEEDED'));
  assert.ok(canTransition('PROCESSING', 'UNKNOWN'));
  assert.ok(canTransition('UNKNOWN', 'SUCCEEDED'));
  assert.ok(!canTransition('UNKNOWN', 'PROCESSING'));
  assert.ok(!canTransition('SUCCEEDED', 'FAILED'), 'a credited payment can never be failed');
  assert.ok(!canTransition('FAILED', 'SUCCEEDED'));
  assert.ok(isTerminal('SUCCEEDED') && isTerminal('FAILED'));
  assert.deepEqual(sourcesOf('SUCCEEDED').sort(), ['PROCESSING', 'UNKNOWN']);
  assert.deepEqual(sourcesOf('UNKNOWN'), ['PROCESSING']);
});

test('requestHash differs when amount, currency or account differ', () => {
  const base = requestHash('a', 100, 'USD');
  assert.equal(base, requestHash('a', 100, 'USD'));
  assert.notEqual(base, requestHash('a', 101, 'USD'));
  assert.notEqual(base, requestHash('a', 100, 'EUR'));
  assert.notEqual(base, requestHash('b', 100, 'USD'));
});
