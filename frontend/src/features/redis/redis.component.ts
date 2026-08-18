import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders, HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SocketService } from '../../core/socket/socket.service';
import { environment } from '../../environments/environment';

type Tab = 'kv' | 'cache' | 'pubsub' | 'json';

interface KvEntry { key: string; value: string; ttl: number; }
interface CacheResult { data: { generatedAt: string; primes: number[]; message: string }; cacheHit: boolean; ttl: number; }
interface PubSubMessage { message: string; sentAt: string; }

@Component({
  selector: 'app-redis',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, PageHeaderComponent],
  templateUrl: './redis.component.html',
  styleUrl: './redis.component.scss',
})
export class RedisComponent implements OnInit, OnDestroy {
  activeTab = signal<Tab>('kv');

  // ── KV state ────────────────────────────────────────────────
  kvKey = '';
  kvValue = '';
  kvTtl = 0;
  kvEntries = signal<KvEntry[]>([]);
  kvGetKey = '';
  kvGetResult = signal<{ value: string | null; ttl: number } | null>(null);
  kvLoading = signal(false);

  // ── Cache state ──────────────────────────────────────────────
  cacheResult = signal<CacheResult | null>(null);
  cacheLoading = signal(false);
  cacheElapsed = signal<number | null>(null);

  // ── Pub/Sub state ────────────────────────────────────────────
  pubMessage = '';
  pubLoading = signal(false);
  receivedMessages = signal<PubSubMessage[]>([]);
  socketConnected = signal(false);

  // ── Redis availability ───────────────────────────────────────
  redisOffline = signal(false);
  redisError   = signal('');

  // ── JSON state ───────────────────────────────────────────────
  jsonKey = 'user:profile';
  jsonValue = '{\n  "name": "Alice",\n  "role": "engineer",\n  "level": 3\n}';
  jsonGetKey = 'user:profile';
  jsonResult = signal<unknown>(null);
  jsonLoading = signal(false);
  jsonError = signal<string | null>(null);

  private subs: Subscription[] = [];

  constructor(
    private http: HttpClient,
    private auth: AuthService,
    private socket: SocketService,
  ) {}

  /**
   * Loads existing KV entries and opens the WebSocket so the backend can push
   * Redis pub/sub messages to this client. Cap the in-memory log at 50 to
   * prevent unbounded growth.
   */
  ngOnInit() {
    this.loadKvEntries();
    const token = this.auth.getAccessToken();
    if (token) {
      this.socket.connect(token);
      this.socketConnected.set(true);
      const sub = this.socket.on<PubSubMessage>('redis:message').subscribe(msg => {
        this.receivedMessages.update(msgs => [msg, ...msgs].slice(0, 50));
      });
      this.subs.push(sub);
    }
  }

  /** Tear down RxJS subscriptions; the socket connection itself is shared and stays alive. */
  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
  }

  private headers(): HttpHeaders {
    const token = this.auth.getAccessToken() ?? '';
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  private api(path: string) {
    return `${environment.apiBaseUrl}/api/redis${path}`;
  }

  /** Treats 503/0 responses as "Redis is down" so the UI can show a banner instead of a raw error. */
  private handleError(err: HttpErrorResponse, resetFn?: () => void): void {
    resetFn?.();
    if (err.status === 503 || err.status === 0) {
      const msg = err.error?.error ?? 'Redis is not available.';
      this.redisOffline.set(true);
      this.redisError.set(msg);
    }
  }

  dismissOffline(): void { this.redisOffline.set(false); }

  // ── KV ops ───────────────────────────────────────────────────
  loadKvEntries() {
    this.kvLoading.set(true);
    this.http.get<{ entries: KvEntry[] }>(this.api('/keys'), { headers: this.headers() })
      .subscribe({
        next: r => { this.kvEntries.set(r.entries); this.kvLoading.set(false); this.redisOffline.set(false); },
        error: (e: HttpErrorResponse) => this.handleError(e, () => this.kvLoading.set(false)),
      });
  }

  kvSet() {
    if (!this.kvKey.trim() || !this.kvValue.trim()) return;
    this.kvLoading.set(true);
    this.http.post(this.api('/set'), { key: this.kvKey, value: this.kvValue, ttl: this.kvTtl || undefined }, { headers: this.headers() })
      .subscribe({
        next: () => { this.kvKey = ''; this.kvValue = ''; this.kvTtl = 0; this.loadKvEntries(); },
        error: (e: HttpErrorResponse) => this.handleError(e, () => this.kvLoading.set(false)),
      });
  }

  kvGet() {
    if (!this.kvGetKey.trim()) return;
    this.http.get<{ value: string | null; ttl: number }>(this.api(`/get/${this.kvGetKey}`), { headers: this.headers() })
      .subscribe({
        next: r => this.kvGetResult.set(r),
        error: (e: HttpErrorResponse) => this.handleError(e),
      });
  }

  kvDelete(key: string) {
    this.http.delete(this.api(`/del/${key}`), { headers: this.headers() })
      .subscribe({
        next: () => this.loadKvEntries(),
        error: (e: HttpErrorResponse) => this.handleError(e),
      });
  }

  // ── Cache ops ────────────────────────────────────────────────
  /** Hits the cache-or-compute endpoint; round-trip timing reveals whether the response was cached. */
  fetchSlowData() {
    this.cacheLoading.set(true);
    const start = Date.now();
    this.http.get<CacheResult>(this.api('/cache/slow-data'), { headers: this.headers() })
      .subscribe({
        next: r => { this.cacheResult.set(r); this.cacheElapsed.set(Date.now() - start); this.cacheLoading.set(false); this.redisOffline.set(false); },
        error: (e: HttpErrorResponse) => this.handleError(e, () => this.cacheLoading.set(false)),
      });
  }

  invalidateCache() {
    this.http.delete(this.api('/cache/slow-data'), { headers: this.headers() })
      .subscribe({
        next: () => { this.cacheResult.set(null); this.cacheElapsed.set(null); },
        error: (e: HttpErrorResponse) => this.handleError(e),
      });
  }

  // ── Pub/Sub ops ──────────────────────────────────────────────
  publish() {
    if (!this.pubMessage.trim()) return;
    this.pubLoading.set(true);
    this.http.post(this.api('/publish'), { message: this.pubMessage }, { headers: this.headers() })
      .subscribe({
        next: () => { this.pubMessage = ''; this.pubLoading.set(false); this.redisOffline.set(false); },
        error: (e: HttpErrorResponse) => this.handleError(e, () => this.pubLoading.set(false)),
      });
  }

  clearMessages() { this.receivedMessages.set([]); }

  // ── JSON ops ─────────────────────────────────────────────────
  /** Parses the textarea content as JSON locally first, then PUTs the parsed object to RedisJSON. */
  jsonSet() {
    this.jsonError.set(null);
    let parsed: unknown;
    try { parsed = JSON.parse(this.jsonValue); } catch { this.jsonError.set('Invalid JSON'); return; }
    this.jsonLoading.set(true);
    this.http.post(this.api('/json/set'), { key: this.jsonKey, value: parsed }, { headers: this.headers() })
      .subscribe({
        next: () => { this.jsonLoading.set(false); this.redisOffline.set(false); },
        error: (e: HttpErrorResponse) => this.handleError(e, () => this.jsonLoading.set(false)),
      });
  }

  jsonGet() {
    this.jsonError.set(null);
    if (!this.jsonGetKey.trim()) return;
    this.jsonLoading.set(true);
    this.http.get<{ value: unknown }>(this.api(`/json/get/${this.jsonGetKey}`), { headers: this.headers() })
      .subscribe({
        next: r => { this.jsonResult.set(r.value); this.jsonLoading.set(false); this.redisOffline.set(false); },
        error: (e: HttpErrorResponse) => this.handleError(e, () => this.jsonLoading.set(false)),
      });
  }

  jsonStringify(v: unknown): string {
    return JSON.stringify(v, null, 2);
  }
}
