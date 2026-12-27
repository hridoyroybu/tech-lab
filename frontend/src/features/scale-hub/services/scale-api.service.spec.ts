import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describeError, money, ScaleApiService } from './scale-api.service';

describe('ScaleApiService', () => {
  let api: ScaleApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ScaleApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('pays with an idempotency key, and tells a new payment from a repeated one', async () => {
    const pay = async (status: number, headers: Record<string, string>) => {
      const done = api.pay('acc-1', 500, 'USD', 'key-00001');
      const req = http.expectOne(r => r.url.endsWith('/scale/accounts/acc-1/payments'));
      expect([req.request.body, req.request.headers.get('Idempotency-Key')]).toEqual([{ amount_minor: 500, currency: 'USD' }, 'key-00001']);
      req.flush({ payment_id: 'p-1' }, { status, statusText: 'OK', headers });
      return done;
    };

    expect(await pay(201, { 'x-served-by': 'api1' })).toMatchObject({ httpStatus: 201, replayed: false, servedBy: 'api1' });
    expect(await pay(200, { 'idempotent-replayed': 'true' })).toMatchObject({ httpStatus: 200, replayed: true, servedBy: null });
  });

  it('a system that is off gives a status, not an error', async () => {
    const done = api.ready();
    http.expectOne(r => r.url.endsWith('/scale/health/ready')).error(new ProgressEvent('error'));
    expect((await done).status).toContain('is the backend running?');
  });
});

describe('describeError', () => {
  const error = (status: number, body: unknown, headers = {}) =>
    describeError(new HttpErrorResponse({ status, statusText: 'Bad', error: body, headers: new HttpHeaders(headers) }));

  it('shows the code and message of the server, and the start of the request id', () => {
    expect(error(422, { error: { code: 'CURRENCY_MISMATCH', message: 'Account is in EUR' } }, { 'x-request-id': '1234567890' }))
      .toBe('422 CURRENCY_MISMATCH: Account is in EUR [request 12345678]');
  });

  it('says how to start Scale Hub when it is off', () => {
    expect(error(502, null)).toContain('docker compose --profile scale up');
    expect(describeError(new Error('plain'))).toBe('plain');
  });
});

describe('money', () => {
  it('shows cents as an amount', () => {
    expect([money('12345'), money(5, 'EUR')]).toEqual(['123.45 USD', '0.05 EUR']);
  });
});
