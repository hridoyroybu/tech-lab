import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { GLOSSARY } from '../shared/glossary';
import { format } from '../shared/format';
import { describeError, InventoryApi } from './inventory.api';

describe('InventoryApi', () => {
  let api: InventoryApi;
  let http: HttpTestingController;
  let idToken: string | null;

  beforeEach(() => {
    jest.useFakeTimers();
    idToken = 'id-token';
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { getIdToken: () => idToken } }],
    });
    api = TestBed.inject(InventoryApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); jest.useRealTimers(); });

  const next = (path: string) => http.expectOne(r => r.url.endsWith(`/inventory${path}`));

  it('leaves empty filters out of the address', () => {
    api.orders({ q: '', status: 'pending', regionId: '' }).subscribe();
    expect(next('/orders').request.params.toString()).toBe('status=pending');
  });

  it('sends the ID token, or nothing when there is none', () => {
    api.me().subscribe();
    expect(next('/me').request.headers.get('X-Id-Token')).toBe('id-token');
    idToken = null;
    api.me().subscribe();
    expect(next('/me').request.headers.has('X-Id-Token')).toBe(false);
  });

  it('asks for fresh data for 5 seconds after a change', () => {
    const asksFresh = () => { api.orders({}).subscribe(); return next('/orders').request.headers.has('x-read-after-write'); };
    expect(asksFresh()).toBe(false);
    api.deleteOrder('DHK-ORD-1').subscribe();
    next('/orders/DHK-ORD-1').flush(null);
    expect(asksFresh()).toBe(true);
    jest.advanceTimersByTime(5001);
    expect(asksFresh()).toBe(false);
  });
});

describe('describeError', () => {
  it('uses the message of the service, and explains when it is off', () => {
    expect(describeError({ status: 409, error: { error: { message: 'Not enough stock' } } } as any)).toBe('Not enough stock');
    expect(describeError({ status: 502 } as any)).toContain('docker compose --profile inventory up -d');
    expect(describeError({ status: 0 } as any)).toContain('not reachable');
  });
});

describe('texts', () => {
  it('shortens big amounts', () => {
    expect([980, 45_300, 1_200_000].map(format.money)).toEqual(['$980', '$45.3K', '$1.2M']);
  });
  it('explains every word in one or two sentences', () => {
    for (const [key, text] of Object.entries(GLOSSARY)) expect([key, text.length > 20 && text.length < 220]).toEqual([key, true]);
  });
});
