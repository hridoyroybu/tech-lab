import '../support/env';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isShardFrozen } from '../../src/lib/errors';
import { isUuid, uuidv7 } from '../../src/lib/uuid';
import { isConnectionError } from '../../src/platform/db';
import { logicalShardFor } from '../../src/platform/shard-router';

describe('choosing a shard', () => {
  it('always gives the same shard for the same account', () => {
    const id = '0190f1e2-1234-7abc-8def-0123456789ab';
    assert.equal(logicalShardFor(id), logicalShardFor(id));
  });

  it('spreads accounts evenly over all 64 shards', () => {
    const accounts = new Array(64).fill(0);
    for (let i = 0; i < 64_000; i++) accounts[logicalShardFor(uuidv7())]++;
    for (const count of accounts) assert.ok(count > 800 && count < 1200, `expected about 1000, got ${count}`);
  });
});

describe('uuidv7', () => {
  it('is a valid id, and later ids sort later', () => {
    const early = uuidv7(1_700_000_000_000), late = uuidv7(1_700_000_000_001);
    assert.ok(isUuid(early) && isUuid(late));
    assert.equal(early.slice(0, 15), '018bcfe5-6800-7');
    assert.ok(early < late);
  });
});

describe('database errors', () => {
  it('tells a lost connection apart from a mistake in the data', () => {
    for (const lost of [{ code: 'ECONNREFUSED' }, new Error('Query read timeout'), new Error('Connection terminated unexpectedly')]) {
      assert.equal(isConnectionError(lost), true);
    }
    for (const other of [{ code: '23505', message: 'duplicate key' }, { code: 'SH001', message: 'WRONG_SHARD' }, null]) {
      assert.equal(isConnectionError(other), false);
    }
  });

  it('knows when a shard is frozen because it is being moved', () => {
    assert.equal(isShardFrozen({ code: 'SH002' }), true);
    assert.equal(isShardFrozen({ code: 'SH001' }), false);
  });
});
