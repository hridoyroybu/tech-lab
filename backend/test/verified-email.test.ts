// The email decides who is an inventory admin, so it must be impossible to fake.
import './support/fake-env'; // first: src/config.ts reads it
import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import type { Request, Response } from 'express';
import * as cognito from '../src/auth/cognito';
import { attachVerifiedEmail } from '../src/auth/middleware';

afterEach(() => mock.restoreAll());

/** Runs the middleware for user "u1" with an ID token holding these claims. */
async function emailFor(claims: Record<string, unknown> | Error, header: string | undefined = 'id-token'): Promise<unknown> {
  mock.method(cognito, 'verifyIdToken', async () => { if (claims instanceof Error) throw claims; return claims; });
  const req = { headers: { 'x-id-token': header }, user: { sub: 'u1' } } as unknown as Request;
  let continued = false;
  await attachVerifiedEmail(req, {} as Response, () => { continued = true; });
  assert.ok(continued, 'the request always continues');
  return req.user!['email'];
}

const mine = { sub: 'u1', email: 'me@example.test' };

test('a confirmed email of the same user is accepted', async () => {
  assert.equal(await emailFor({ ...mine, email_verified: true }), 'me@example.test');
});
test('a Google login counts as confirmed', async () => {
  assert.equal(await emailFor({ ...mine, email_verified: false, identities: [{ providerName: 'Google' }] }), 'me@example.test');
});
test('an unconfirmed email is ignored', async () => {
  assert.equal(await emailFor({ ...mine, email_verified: false }), undefined);
});
test("someone else's token is ignored", async () => {
  assert.equal(await emailFor({ sub: 'u2', email: 'admin@example.test', email_verified: true }), undefined);
});
test('an invalid or missing token gives no email', async () => {
  assert.equal(await emailFor(new Error('bad signature')), undefined);
  mock.restoreAll();
  assert.equal(await emailFor({ ...mine, email_verified: true }, ''), undefined);
});
