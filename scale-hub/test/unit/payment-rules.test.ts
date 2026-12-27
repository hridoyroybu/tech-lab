import '../support/env';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { requestHash } from '../../src/domains/payments/payment.service';
import { canTransition, isTerminal, sourcesOf } from '../../src/domains/payments/state';
import { parseConsistency } from '../../src/domains/replica/read-consistency';

describe('payment status', () => {
  it('may go from "processing" or "unknown" to a final status', () => {
    assert.deepEqual(sourcesOf('SUCCEEDED').sort(), ['PROCESSING', 'UNKNOWN']);
    assert.deepEqual(sourcesOf('UNKNOWN'), ['PROCESSING']);
    assert.ok(canTransition('UNKNOWN', 'SUCCEEDED'));
    assert.ok(!canTransition('UNKNOWN', 'PROCESSING'));
  });

  it('never changes again once it is final', () => {
    assert.ok(isTerminal('SUCCEEDED') && isTerminal('FAILED'));
    assert.ok(!canTransition('SUCCEEDED', 'FAILED'));
    assert.ok(!canTransition('FAILED', 'SUCCEEDED'));
  });
});

describe('requestHash', () => {
  it('is the same only for the same account, amount and currency', () => {
    const hash = requestHash('a', 100, 'USD');
    assert.equal(requestHash('a', 100, 'USD'), hash);
    for (const other of [requestHash('b', 100, 'USD'), requestHash('a', 101, 'USD'), requestHash('a', 100, 'EUR')]) assert.notEqual(other, hash);
  });
});

describe('parseConsistency', () => {
  it('reads from the main database unless asked otherwise', () => {
    assert.equal(parseConsistency(undefined), 'strong');
    assert.equal(parseConsistency('ryw'), 'ryw');
    assert.throws(() => parseConsistency('sometimes'));
  });
});
