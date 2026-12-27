import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';

const MINUTE = 60_000;
const ID_TOKEN = `h.${btoa(JSON.stringify({ sub: 'u-1', email: 'ada@example.com' }))}.s`;
const TOKENS = { access_token: 'access-1', id_token: ID_TOKEN, expires_in: 3600, refresh_token: 'refresh-1' };

describe('AuthService with a backend', () => {
  let http: HttpTestingController;

  /** Starts the service like a page load does: it reads what is in the browser's storage. */
  function start(): AuthService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  }

  async function signIn(): Promise<AuthService> {
    const auth = start();
    sessionStorage.setItem('pkce_verifier', 'verifier-1');
    const done = auth.exchangeCode('code-1');
    http.expectOne(r => r.url.endsWith('/auth/callback')).flush(TOKENS);
    await done;
    return auth;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(); // jsdom cannot open another page and says so
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    http.verify();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('trades the login code through the backend, and uses the PKCE secret only once', async () => {
    const auth = start();
    sessionStorage.setItem('pkce_verifier', 'verifier-1');

    const done = auth.exchangeCode('code-1');
    const { request } = http.expectOne(r => r.url.endsWith('/auth/callback'));

    expect([request.params.get('code'), request.params.get('code_verifier')]).toEqual(['code-1', 'verifier-1']);
    await expect(auth.exchangeCode('code-1')).rejects.toThrow('No PKCE verifier');
    void done.catch(() => undefined);
  });

  it('knows who is signed in, also after a page refresh', async () => {
    await signIn();

    const afterRefresh = start();

    expect(afterRefresh.isAuthenticated()).toBe(true);
    expect(afterRefresh.getUser()).toEqual({ sub: 'u-1', email: 'ada@example.com' });
    expect(afterRefresh.getSavedUserInfo()).toEqual({ email: 'ada@example.com' });
  });

  it('gets new tokens five minutes before the old ones expire', async () => {
    const auth = await signIn();

    jest.advanceTimersByTime(54 * MINUTE);
    http.expectNone(r => r.url.endsWith('/auth/refresh'));
    jest.advanceTimersByTime(MINUTE);
    const refresh = http.expectOne(r => r.url.endsWith('/auth/refresh'));
    refresh.flush({ ...TOKENS, access_token: 'access-2' });
    await jest.advanceTimersByTimeAsync(0);

    expect(refresh.request.body).toEqual({ refresh_token: 'refresh-1' });
    expect(auth.getAccessToken()).toBe('access-2');
  });

  it('signs out and forgets everything when new tokens are refused', async () => {
    const auth = await signIn();

    const done = auth.refreshTokens();
    http.expectOne(r => r.url.endsWith('/auth/refresh')).flush('', { status: 401, statusText: 'Unauthorized' });
    await done;

    expect(auth.isAuthenticated()).toBe(false);
    expect(localStorage).toHaveLength(0);
  });

  it('a broken token means nobody is signed in, not a crash', () => {
    localStorage.setItem('id_token', 'not-a-token');
    localStorage.setItem('user_info', '{broken');

    const auth = start();

    expect(auth.getUser()).toBeNull();
    expect(auth.getSavedUserInfo()).toBeNull();
  });
});
