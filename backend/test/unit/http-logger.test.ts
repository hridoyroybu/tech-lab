import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redactBody } from '../../src/http-logger';

describe('redactBody', () => {
  it('hides login codes in a form', () => {
    const out = redactBody('grant_type=authorization_code&code=abc123&code_verifier=xyz&client_id=pub');

    assert.doesNotMatch(out, /abc123|xyz/);
    assert.match(out, /client_id=pub/);
    assert.match(out, /grant_type=authorization_code/);
  });

  it('hides tokens in an object, nested ones included', () => {
    const out = redactBody({ access_token: 'my-secret', nested: { refresh_token: 'r-secret', keep: 'ok' }, expires_in: 3600 });

    assert.doesNotMatch(out, /secret/);
    assert.match(out, /"keep":"ok"/);
    assert.match(out, /"expires_in":3600/);
  });

  it('hides tokens in JSON text', () => {
    assert.doesNotMatch(redactBody(JSON.stringify({ id_token: 'top-secret', ok: true })), /top-secret/);
  });

  it('gives empty text for an empty body', () => {
    assert.equal(redactBody(undefined), '');
    assert.equal(redactBody(null), '');
  });
});
