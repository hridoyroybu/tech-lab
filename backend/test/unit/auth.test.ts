import { api } from '../support/app'; // first: it sets the made-up settings
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import axios from 'axios';
import type { Request, Response } from 'express';
import * as cognito from '../../src/auth/cognito';
import { attachVerifiedEmail, verifyToken } from '../../src/auth/middleware';
import { authRouter } from '../../src/routes/auth.routes';

const http = api({ '/auth': authRouter });

/** Cognito's token endpoint, answered by the test. Returns what we sent to it. */
function cognitoAnswers(answer: object | Error) {
  const post = mock.method(axios, 'post', async () => {
    if (answer instanceof Error) throw answer;
    return { data: answer };
  });
  return () => {
    const [url, form, options] = post.mock.calls[0]!.arguments as unknown as [string, string, { headers: Record<string, string> }];
    return { url, form: Object.fromEntries(new URLSearchParams(form)), headers: options.headers };
  };
}

afterEach(() => mock.restoreAll());

describe('login', () => {
  const query = { code: 'c-1', redirect_uri: 'http://localhost:4200/callback', code_verifier: 'v-1' };

  it('trades the code for tokens and proves who we are with the client secret', async () => {
    const sent = cognitoAnswers({ access_token: 'a', id_token: 'i', expires_in: 3600, refresh_token: 'r' });

    const res = await http.get('/auth/callback').query(query);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { access_token: 'a', id_token: 'i', expires_in: 3600, refresh_token: 'r' });
    assert.equal(sent().url, 'https://test-domain.auth.eu-test-1.amazoncognito.com/oauth2/token');
    assert.deepEqual(sent().form, { grant_type: 'authorization_code', client_id: 'test-client', ...query });
    assert.equal(sent().headers['Authorization'], `Basic ${Buffer.from('test-client:test-client-secret').toString('base64')}`);
  });

  it('refuses a request without code, address or verifier', async () => {
    for (const missing of Object.keys(query)) {
      const res = await http.get('/auth/callback').query({ ...query, [missing]: '' });
      assert.equal(res.status, 400, missing);
    }
  });

  it('passes on the reason when Cognito says no', async () => {
    cognitoAnswers(Object.assign(new Error('400'), { response: { data: { error: 'invalid_grant', error_description: 'Code expired' } } }));

    const res = await http.get('/auth/callback').query(query);

    assert.equal(res.status, 502);
    assert.equal(res.body.error, 'invalid_grant');
    assert.equal(res.body.error_description, 'Code expired');
  });
});

describe('staying logged in', () => {
  it('gets new tokens and keeps the same refresh token', async () => {
    const sent = cognitoAnswers({ access_token: 'a2', id_token: 'i2', expires_in: 3600 });

    const res = await http.post('/auth/refresh').send({ refresh_token: 'r-1' });

    assert.deepEqual(res.body, { access_token: 'a2', id_token: 'i2', expires_in: 3600, refresh_token: 'r-1' });
    assert.equal(sent().form['grant_type'], 'refresh_token');
  });

  it('refuses a request without a refresh token', async () => {
    assert.equal((await http.post('/auth/refresh').send({})).status, 400);
  });
});

describe('verifyToken', () => {
  /** Runs the check and returns the status, or "next" when the request may go on. */
  async function check(authorization?: string): Promise<unknown> {
    let outcome: unknown;
    const res = { status: (code: number) => { outcome = code; return res; }, json: () => res } as unknown as Response;
    await verifyToken({ headers: { authorization } } as unknown as Request, res, () => { outcome = 'next'; });
    return outcome;
  }

  it('lets a valid access token through', async () => {
    mock.method(cognito, 'verifyAccessToken', async () => ({ sub: 'u1' }));
    assert.equal(await check('Bearer good'), 'next');
  });

  it('answers 401 without a token, or with a bad one', async () => {
    mock.method(cognito, 'verifyAccessToken', async () => { throw new Error('bad signature'); });
    assert.equal(await check(undefined), 401);
    assert.equal(await check('Basic abc'), 401);
    assert.equal(await check('Bearer forged'), 401);
  });
});

// The email decides who is an inventory admin, so it must be impossible to fake.
describe('attachVerifiedEmail', () => {
  const mine = { sub: 'u1', email: 'me@example.test' };

  /** Runs the middleware for user "u1" with an ID token holding these claims. */
  async function emailFor(claims: Record<string, unknown> | Error, header = 'id-token'): Promise<unknown> {
    mock.method(cognito, 'verifyIdToken', async () => { if (claims instanceof Error) throw claims; return claims; });
    const req = { headers: { 'x-id-token': header }, user: { sub: 'u1' } } as unknown as Request;
    let continued = false;
    await attachVerifiedEmail(req, {} as Response, () => { continued = true; });
    assert.ok(continued, 'the request always continues');
    return req.user!['email'];
  }

  it('accepts a confirmed email of the same user', async () => {
    assert.equal(await emailFor({ ...mine, email_verified: true }), 'me@example.test');
  });

  it('counts a Google login as confirmed', async () => {
    assert.equal(await emailFor({ ...mine, email_verified: false, identities: [{ providerName: 'Google' }] }), 'me@example.test');
  });

  it('ignores an unconfirmed email', async () => {
    assert.equal(await emailFor({ ...mine, email_verified: false }), undefined);
  });

  it("ignores someone else's token", async () => {
    assert.equal(await emailFor({ sub: 'u2', email: 'admin@example.test', email_verified: true }), undefined);
  });

  it('gives no email for an invalid or missing token', async () => {
    assert.equal(await emailFor(new Error('bad signature')), undefined);
    assert.equal(await emailFor({ ...mine, email_verified: true }, ''), undefined);
  });
});
