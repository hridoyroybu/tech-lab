import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatLogLine } from '../src/lib/logger';

const NOW = new Date('2026-12-11T10:00:00.000Z');

test('log line is one JSON object with level, service and merged meta', () => {
  const line = JSON.parse(formatLogLine('info', 'Upstream listening', [{ port: 3001 }], NOW));
  assert.deepEqual(line, { timestamp: NOW.toISOString(), level: 'info', service: 'backend', msg: 'Upstream listening', port: 3001 });
});

test('Errors become error + stack; extra strings are appended to msg', () => {
  const line = JSON.parse(formatLogLine('error', 'Token exchange failed:', ['invalid_grant', new Error('boom')], NOW));
  assert.equal(line.msg, 'Token exchange failed: invalid_grant');
  assert.equal(line.error, 'boom');
  assert.match(line.stack, /boom/);
});
