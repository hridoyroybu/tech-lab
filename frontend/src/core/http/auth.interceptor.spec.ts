import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let token: string | null;

  /** The Authorization header a request to this address is sent with. */
  function sentWith(url: string, headers: Record<string, string> = {}): string | null {
    TestBed.inject(HttpClient).get(url, { headers }).subscribe();
    return TestBed.inject(HttpTestingController).expectOne(url).request.headers.get('Authorization');
  }

  beforeEach(() => {
    token = 'my-token';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
        { provide: AuthService, useValue: { getAccessToken: () => token } },
      ],
    });
  });

  it('adds the token to every request, when there is one', () => {
    expect(sentWith('/api/jobs')).toBe('Bearer my-token');
    token = null;
    expect(sentWith('/api/other')).toBeNull();
  });

  it('never sends the token to the login server or to the open CORS demo', () => {
    expect(sentWith('https://login.example.com/oauth2/token')).toBeNull();
    expect(sentWith('/api/cors-demo/open')).toBeNull();
  });

  it('keeps an Authorization header that is already there', () => {
    expect(sentWith('/api/jobs', { Authorization: 'Basic abc' })).toBe('Basic abc');
  });
});
