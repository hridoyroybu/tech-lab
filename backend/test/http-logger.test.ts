import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactBody } from '../src/http-logger';

test('redacts OAuth fields in form-encoded bodies', () => {
  const out = redactBody('grant_type=authorization_code&code=abc123&code_verifier=xyz&client_id=pub');
  assert.ok(!out.includes('abc123'));
  assert.ok(!out.includes('xyz'));
  assert.match(out, /client_id=pub/);
  assert.match(out, /grant_type=authorization_code/);
});

test('redacts tokens in JSON objects, nested ones included', () => {
  const out = redactBody({
    access_token: 'eyJhbGciOi.secret',
    nested: { refresh_token: 'r-secret', keep: 'ok' },
    expires_in: 3600,
  });
  assert.ok(!out.includes('secret'));
  assert.match(out, /"keep":"ok"/);
  assert.match(out, /"expires_in":3600/);
});

test('redacts tokens in JSON strings', () => {
  const out = redactBody(JSON.stringify({ id_token: 'top-secret', ok: true }));
  assert.ok(!out.includes('top-secret'));
});

test('handles empty bodies', () => {
  assert.equal(redactBody(undefined), '');
  assert.equal(redactBody(null), '');
});
