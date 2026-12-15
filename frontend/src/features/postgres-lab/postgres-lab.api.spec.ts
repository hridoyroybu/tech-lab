// UNIT — PostgresLabApi builds the right HTTP calls (no real network).
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PostgresLabApi } from './postgres-lab.api';
import { environment } from '../../environments/environment';
import { sampleSummary, writeResponse } from './testing/fixtures';

describe('PostgresLabApi', () => {
  const base = `${environment.apiBaseUrl}/api/postgres-lab`;
  let api: PostgresLabApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(PostgresLabApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify()); // no unexpected or missing requests

  it('GET summary and dashboard', () => {
    let got: unknown;
    api.summary().subscribe(s => (got = s));
    const req = http.expectOne(`${base}/summary`);
    expect(req.request.method).toBe('GET');
    req.flush(sampleSummary());
    expect(got).toEqual(sampleSummary());

    api.dashboard().subscribe();
    expect(http.expectOne(`${base}/dashboard`).request.method).toBe('GET');
  });

  it('POST reset / clear with an empty body', () => {
    api.loadSample().subscribe();
    const reset = http.expectOne(`${base}/reset`);
    expect(reset.request.method).toBe('POST');
    expect(reset.request.body).toEqual({});
    reset.flush(writeResponse('Sample data loaded.'));

    api.clearAll().subscribe();
    expect(http.expectOne(`${base}/clear`).request.method).toBe('POST');
  });

  it('storage: POST to create, PUT to the id to edit, DELETE by id', () => {
    const input = { warehouseId: 'WH-KHL', name: 'Khulna', region: 'Khulna', capacityUnits: 50, pickPriority: 4 };
    api.saveWarehouse(input, false).subscribe();
    const create = http.expectOne(`${base}/warehouses`);
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(input);

    api.saveWarehouse(input, true).subscribe();
    expect(http.expectOne(`${base}/warehouses/WH-KHL`).request.method).toBe('PUT');

    api.deleteWarehouse('WH-KHL').subscribe();
    expect(http.expectOne(`${base}/warehouses/WH-KHL`).request.method).toBe('DELETE');
  });

  it('URL-encodes ids so odd input cannot change the path', () => {
    api.deleteProduct('A/B?x=1').subscribe();
    http.expectOne(`${base}/products/A%2FB%3Fx%3D1`);
    api.deleteCustomer('C 1').subscribe();
    http.expectOne(`${base}/customers/C%201`);
    api.orderAction('ORD/1', 'ship').subscribe();
    http.expectOne(`${base}/orders/ORD%2F1/ship`);
  });

  it('product, customer, stock and order writes', () => {
    api.saveProduct({ sku: 'SKU-1', name: 'n', category: 'c', unitPrice: 1, reorderPoint: 0 }, true).subscribe();
    expect(http.expectOne(`${base}/products/SKU-1`).request.method).toBe('PUT');

    api.saveCustomer({ name: 'n', email: 'e@x.io', segment: 'business', city: 'c' }, null).subscribe();
    expect(http.expectOne(`${base}/customers`).request.method).toBe('POST');
    api.saveCustomer({ name: 'n', email: 'e@x.io', segment: 'business', city: 'c' }, 'C-100').subscribe();
    expect(http.expectOne(`${base}/customers/C-100`).request.method).toBe('PUT');

    api.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-1', mode: 'receive', quantity: 3, note: '' }).subscribe();
    expect(http.expectOne(`${base}/stock`).request.body).toEqual(
      { warehouseId: 'WH-DHK', sku: 'SKU-1', mode: 'receive', quantity: 3, note: '' });

    const order = { customerId: 'C-100', priority: 'vip' as const, orderDate: '2026-12-15', note: '', lines: [{ sku: 'SKU-1', quantity: 2 }] };
    api.saveOrder(order, null).subscribe();
    expect(http.expectOne(`${base}/orders`).request.method).toBe('POST');
    api.saveOrder(order, 'ORD-9001').subscribe();
    expect(http.expectOne(`${base}/orders/ORD-9001`).request.method).toBe('PUT');
    api.deleteOrder('ORD-9001').subscribe();
    expect(http.expectOne(`${base}/orders/ORD-9001`).request.method).toBe('DELETE');
  });

  it('order actions POST to /orders/:id/:action', () => {
    for (const action of ['allocate', 'release', 'ship', 'cancel'] as const) {
      api.orderAction('ORD-9001', action).subscribe();
      const req = http.expectOne(`${base}/orders/ORD-9001/${action}`);
      expect(req.request.method).toBe('POST');
    }
  });
});
