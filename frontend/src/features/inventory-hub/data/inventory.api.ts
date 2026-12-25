import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { environment } from '../../../environments/environment';
import {
  ActionResult, Check, Customer, CustomerInput, Dashboard, ImportJob, IndexComparison, List, Me, Monitoring, Movement,
  OrderAction, OrderDetail, OrderFilter, OrderInput, OrderSummary, Page, Product, ProductInput, Shipment, StockInput,
  StockRow, Storage, StorageInput,
} from './inventory.models';

type Query = Record<string, string | number | boolean | null | undefined>;

/** Read copies may be a moment behind, so for this long after a change we ask for the newest data. */
const FRESH_READS_MS = 5000;

/** Every call to inventory-hub. All of them go through the gateway (/inventory). */
@Injectable({ providedIn: 'root' })
export class InventoryApi {
  private readonly base = `${environment.apiBaseUrl}/inventory`;
  private freshUntil = 0;

  constructor(private http: HttpClient, private auth: AuthService) {}

  me(): Observable<Me> { return this.get('/me'); }
  dashboard(): Observable<Dashboard> { return this.get('/dashboard'); }

  products(archived = false): Observable<List<Product>> { return this.get('/products', { archived }); }
  createProduct(p: ProductInput): Observable<Product> { return this.change('POST', '/products', p); }
  updateProduct({ sku, ...body }: ProductInput): Observable<Product> { return this.change('PUT', `/products/${sku}`, body); }
  restoreProduct(sku: string): Observable<Product> { return this.change('POST', `/products/${sku}/restore`, {}); }
  archiveProduct(sku: string): Observable<void> { return this.change('DELETE', `/products/${sku}`); }

  customers(q: string, offset = 0, limit = 20): Observable<{ items: Customer[]; total: number }> { return this.get('/customers', { q, offset, limit }); }
  createCustomer(c: CustomerInput): Observable<Customer> { return this.change('POST', '/customers', c); }
  updateCustomer(id: string, c: CustomerInput): Observable<Customer> { return this.change('PUT', `/customers/${id}`, c); }
  deleteCustomer(id: string): Observable<void> { return this.change('DELETE', `/customers/${id}`); }

  storages(): Observable<List<Storage>> { return this.get('/storages'); }
  createStorage(s: StorageInput): Observable<{ storageId: string; shardId: number }> { return this.change('POST', '/storages', s); }
  updateStorage(id: string, s: Omit<StorageInput, 'regionId' | 'code'>): Observable<unknown> { return this.change('PUT', `/storages/${id}`, s); }
  deleteStorage(id: string): Observable<void> { return this.change('DELETE', `/storages/${id}`); }

  stock(storageId: string, sku: string): Observable<List<StockRow> & { more: boolean }> { return this.get('/stock', { storageId, sku }); }
  moveStock(m: StockInput): Observable<{ onHand: number; before: number }> { return this.change('POST', '/stock/moves', m); }
  movements(): Observable<List<Movement>> { return this.get('/stock/movements'); }

  orders(filter: Partial<OrderFilter>, cursor: string | null = null): Observable<Page<OrderSummary>> { return this.get('/orders', { ...filter, cursor }); }
  order(id: string): Observable<OrderDetail> { return this.get(`/orders/${id}`); }
  /** The key makes it safe to press "Create" twice: the second press returns the same order. */
  createOrder(o: OrderInput, idempotencyKey: string): Observable<OrderDetail> { return this.change('POST', '/orders', o, { 'Idempotency-Key': idempotencyKey }); }
  updateOrder(id: string, o: OrderInput): Observable<OrderDetail> { return this.change('PUT', `/orders/${id}`, o); }
  deleteOrder(id: string): Observable<void> { return this.change('DELETE', `/orders/${id}`); }
  act(id: string, action: OrderAction): Observable<ActionResult> { return this.change('POST', `/orders/${id}/${action}`, {}); }

  shipments(filter: { status: string; storageId: string; orderId: string }, cursor: string | null = null): Observable<Page<Shipment>> { return this.get('/shipments', { ...filter, cursor }); }
  pack(id: string): Observable<Shipment> { return this.change('POST', `/shipments/${id}/pack`, {}); }

  latestImport(): Observable<{ job: ImportJob | null }> { return this.get('/samples/latest'); }
  importSample(orders: number): Observable<ImportJob> { return this.change('POST', '/samples', { orders }); }

  monitoring(): Observable<Monitoring> { return this.get('/monitoring'); }
  checks(): Observable<{ checks: Check[] }> { return this.get('/monitoring/checks'); }
  indexes(): Observable<{ comparisons: IndexComparison[] }> { return this.get('/monitoring/indexes'); }

  private get<T>(path: string, query: Query = {}): Observable<T> {
    const params: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(query)) if (value !== '' && value != null) params[key] = value;
    const headers = { ...this.identity(), ...(Date.now() < this.freshUntil && { 'x-read-after-write': '1' }) };
    return this.http.get<T>(this.base + path, { params, headers });
  }

  private change<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Observable<T> {
    return this.http.request<T>(method, this.base + path, { body, headers: { ...this.identity(), ...extra } })
      .pipe(tap(() => { this.freshUntil = Date.now() + FRESH_READS_MS; }));
  }

  /** The login token has no email in it. The gateway reads the (verified) email from this one, to know who is an admin. */
  private identity(): Record<string, string> {
    const token = this.auth.getIdToken();
    return token ? { 'X-Id-Token': token } : {};
  }
}

/** Turns any failed call into one sentence for the user. */
export function describeError(err: HttpErrorResponse): string {
  if (err.status === 0) return 'The backend is not reachable. Is it running?';
  if (err.status === 502) return 'Inventory Hub is not running. Start it with: docker compose --profile inventory up -d';
  if (err.status === 401) return 'Your login has expired. Please log in again.';
  return err.error?.error?.message ?? 'Something went wrong. Please try again.';
}
