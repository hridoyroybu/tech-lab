import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';

// The online build: no backend, so login talks to Cognito directly.
jest.mock('../config/app-mode', () => ({ ...jest.requireActual('../config/app-mode'), AUTH_VIA_BACKEND: false }));

import { AuthService } from './auth.service';

const TOKENS = { access_token: 'a.b.c', id_token: 'h.' + btoa(JSON.stringify({ sub: '1', email: 'x@example.com' })) + '.s', expires_in: 3600 };

describe('AuthService online, without a backend', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  const tokenUrl = `https://${environment.cognitoAuthDomain}/oauth2/token`;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('trades the login code with Cognito directly, with PKCE and no secret', async () => {
    sessionStorage.setItem('pkce_verifier', 'verifier-123');
    const done = auth.exchangeCode('code-abc');

    const req = http.expectOne(tokenUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Content-Type')).toBe('application/x-www-form-urlencoded');
    const body = new URLSearchParams(req.request.body as string);
    expect(Object.fromEntries(body)).toEqual({
      client_id: environment.cognitoClientId,
      grant_type: 'authorization_code',
      code: 'code-abc',
      redirect_uri: environment.cognitoRedirectUri,
      code_verifier: 'verifier-123',
    });
    expect(body.has('client_secret')).toBe(false);
    req.flush(TOKENS);

    await done;
    expect(auth.getAccessToken()).toBe('a.b.c');
  });

  it('refreshes with Cognito directly', async () => {
    localStorage.setItem('refresh_token', 'r-1');
    const done = auth.refreshTokens();

    const req = http.expectOne(tokenUrl);
    expect(Object.fromEntries(new URLSearchParams(req.request.body as string))).toEqual({
      client_id: environment.cognitoClientId,
      grant_type: 'refresh_token',
      refresh_token: 'r-1',
    });
    req.flush(TOKENS);
    await done;
  });
});
