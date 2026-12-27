import '../support/env';
import { FakePsp } from '../support/fake-psp';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { chargePsp, lookupPsp } from '../../src/domains/payments/psp-client';
import { uuidv7 } from '../../src/lib/uuid';

describe('charging a card at the payment company', () => {
  let psp: FakePsp, key: string;
  before(async () => { psp = await FakePsp.start(); });
  after(() => psp.stop());
  beforeEach(() => { key = uuidv7(); });

  const charge = () => chargePsp(key, 500, 'USD', psp.url, 300);
  const lookup = () => lookupPsp(key, psp.url);

  it('the same key never charges twice', async () => {
    const before = (await psp.charged()).count;

    const first = await charge();

    assert.equal(first.kind, 'succeeded');
    assert.deepEqual(await charge(), first);
    assert.equal((await psp.charged()).count, before + 1);
  });

  it('a refused card is a clear no', async () => {
    await psp.behave('decline');
    assert.deepEqual(await charge(), { kind: 'declined', code: 'card_declined' });
  });

  it('no answer means "we do not know", because the card may be charged', async () => {
    await psp.behave('timeout_after_charge');
    assert.deepEqual(await charge(), { kind: 'unknown', reason: 'psp_timeout' });
    assert.equal((await lookup()).kind, 'succeeded');
  });

  it('an error also means "we do not know"', async () => {
    await psp.behave('error_after_charge');
    assert.deepEqual(await charge(), { kind: 'unknown', reason: 'psp_http_500' });
    assert.equal((await lookup()).kind, 'succeeded');
  });

  it('when nothing was charged, trying again with the same key is safe', async () => {
    await psp.behave('error_before_charge');
    assert.deepEqual(await charge(), { kind: 'unknown', reason: 'psp_http_503' });
    assert.deepEqual(await lookup(), { kind: 'not_found' });

    await psp.behave('ok');
    assert.equal((await charge()).kind, 'succeeded');
  });

  it('a company we cannot reach is "unknown" too, never "failed"', async () => {
    assert.equal((await chargePsp(key, 100, 'USD', 'http://127.0.0.1:9', 500)).kind, 'unknown');
  });

  it('refuses a behaviour that does not exist', async () => {
    assert.equal(await psp.behave('explode'), 400);
  });
});
