import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatLogLine } from '../../src/lib/logger';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const line = (...args: [level: 'info' | 'error', msg: string, extra: unknown[]]) => JSON.parse(formatLogLine(...args, NOW));

describe('formatLogLine', () => {
  it('writes one JSON object with level, service and the extra fields', () => {
    assert.deepEqual(line('info', 'Upstream listening', [{ port: 3001 }]), {
      timestamp: NOW.toISOString(), level: 'info', service: 'backend', msg: 'Upstream listening', port: 3001,
    });
  });

  it('keeps the message and stack of an error, and adds extra text to the message', () => {
    const { msg, error, stack } = line('error', 'Token exchange failed:', ['invalid_grant', new Error('boom')]);

    assert.equal(msg, 'Token exchange failed: invalid_grant');
    assert.equal(error, 'boom');
    assert.match(stack, /boom/);
  });
});
