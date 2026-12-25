import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isConnectionError } from '../src/platform/db';
import { parseConsistency } from '../src/domains/replica/read-consistency';
import { isShardFrozen } from '../src/lib/errors';

test('connection failures are told apart from SQL errors', () => {
  assert.equal(isConnectionError({ code: 'ECONNREFUSED' }), true);
  assert.equal(isConnectionError(new Error('Query read timeout')), true);
  assert.equal(isConnectionError(new Error('Connection terminated unexpectedly')), true);
  assert.equal(isConnectionError({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isConnectionError({ code: 'SH001', message: 'WRONG_SHARD' }), false);
  assert.equal(isConnectionError(null), false);
});

test('consistency levels: default strong, unknown rejected', () => {
  assert.equal(parseConsistency(undefined), 'strong');
  assert.equal(parseConsistency('ryw'), 'ryw');
  assert.throws(() => parseConsistency('sometimes'));
});

test('frozen-shard error is recognised by its SQLSTATE', () => {
  assert.equal(isShardFrozen({ code: 'SH002' }), true);
  assert.equal(isShardFrozen({ code: 'SH001' }), false);
});
