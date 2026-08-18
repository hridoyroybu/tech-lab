import { Component, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpResponse, HttpErrorResponse } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

// ── Types ─────────────────────────────────────────────────────

interface CcResult {
  status: number;
  headers: Record<string, string>;
  body: { directive: string; timestamp: string; value: number };
  durationMs: number;
  fromCache: boolean;
}

interface EtagResult {
  status: number;
  etag: string | null;
  body: { data: string; version: number; etag: string; timestamp: string } | null;
  durationMs: number;
}

interface LmResult {
  status: number;
  lastModified: string | null;
  body: { data: string; lastModified: string } | null;
  durationMs: number;
}

// ── Directive metadata ────────────────────────────────────────

interface DirectiveMeta {
  key: string;
  label: string;
  shortLabel: string;
  header: string;
  explanation: string;
  useCase: string;
}

@Component({
  selector: 'app-http-cache',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './http-cache.component.html',
  styleUrl: './http-cache.component.scss',
})
export class HttpCacheComponent {
  @Input() compact = false;

  private readonly base = `${environment.apiBaseUrl}/api/http-cache`;

  // ── Tab ──────────────────────────────────────────────────────
  activeTab = signal<'cache-control' | 'etag' | 'last-modified'>('cache-control');

  // ── Cache-Control state ───────────────────────────────────────
  selectedDirective = signal<string>('max-age');
  ccResult = signal<CcResult | null>(null);
  ccHistory = signal<CcResult[]>([]);
  ccRunning = false;

  readonly directives: DirectiveMeta[] = [
    {
      key: 'max-age',
      label: 'max-age',
      shortLabel: '30s',
      header: 'public, max-age=30',
      explanation: 'For the first 30 seconds, the cached response is fresh. The browser or CDN can use it directly without asking the server.',
      useCase: 'Good for public or static data that can safely stay the same for a short time.',
    },
    {
      key: 'no-cache',
      label: 'no-cache',
      shortLabel: 'Revalidate',
      header: 'no-cache',
      explanation: 'The response may be cached, but the cache MUST revalidate with the server before serving it. If the server returns 304, the cached copy is used.',
      useCase: 'HTML pages — you want the browser to cache the page but always confirm it\'s still fresh before showing it.',
    },
    {
      key: 'no-store',
      label: 'no-store',
      shortLabel: 'Never',
      header: 'no-store',
      explanation: 'The response must NEVER be stored in any cache — not even temporarily. Every request goes to the server for a fresh copy.',
      useCase: 'Sensitive data like bank statements, medical records, or anything that must not be retained on disk.',
    },
    {
      key: 'public',
      label: 'public',
      shortLabel: 'Shared 60s',
      header: 'public, max-age=60',
      explanation: 'Explicitly marks the response as cacheable by shared caches (CDNs, proxies) in addition to the browser cache. Useful when responses are the same for all users.',
      useCase: 'Public API responses, marketing pages, or any resource that is identical for all users and safe to cache at the CDN edge.',
    },
    {
      key: 'private',
      label: 'private',
      shortLabel: 'Browser only',
      header: 'private, max-age=60',
      explanation: 'Only the end-user\'s browser may cache this response. Shared caches (CDNs, proxies) must not store it. Still cached locally for 60 seconds.',
      useCase: 'Authenticated user data — safe to cache in the browser but must not be stored on a shared CDN where other users could see it.',
    },
    {
      key: 'swr',
      label: 'stale-while-revalidate',
      shortLabel: 'Serve stale',
      header: 'public, max-age=10, stale-while-revalidate=30',
      explanation: 'Serve from cache immediately (even if stale, for up to 30 s after the 10 s max-age expires). In the background, silently revalidate with the server.',
      useCase: 'News feeds, dashboards — users get an instant response and the cache is refreshed in the background. Eliminates the penalty of waiting for revalidation.',
    },
  ];

  // ── ETag state ────────────────────────────────────────────────
  etagResult = signal<EtagResult | null>(null);
  lastEtag = signal<string | null>(null);
  etagRunning = false;

  // ── Last-Modified state ───────────────────────────────────────
  lmResult = signal<LmResult | null>(null);
  lmRunning = false;

  constructor(private http: HttpClient) {}

  // ── Cache-Control methods ─────────────────────────────────────

  setDirective(key: string): void {
    this.selectedDirective.set(key);
    this.ccResult.set(null);
  }

  /**
   * Fetches the demo endpoint with the chosen Cache-Control directive and
   * records the response. Heuristic cache-hit detection: if the server's
   * `value` field matches the previous response (server increments on every
   * uncached request) OR the round trip was suspiciously fast (<5 ms), treat
   * the response as having come from the browser's HTTP cache.
   */
  fetchWithDirective(): void {
    this.ccRunning = true;
    const t0 = Date.now();
    const url = `${this.base}/cache-control?directive=${this.selectedDirective()}`;

    this.http.get<{ directive: string; timestamp: string; value: number }>(url, {
      observe: 'response' as const,
    }).subscribe({
      next: (resp: HttpResponse<{ directive: string; timestamp: string; value: number }>) => {
        const durationMs = Date.now() - t0;
        const headers: Record<string, string> = {};
        for (const key of resp.headers.keys()) {
          headers[key] = resp.headers.get(key) ?? '';
        }
        const body = resp.body!;

        // Detect cache hit: same value as last request OR very fast response
        const history = this.ccHistory();
        const lastValue = history.length > 0 ? history[history.length - 1].body.value : null;
        const fromCache = lastValue !== null && (body.value === lastValue || durationMs < 5);

        const result: CcResult = {
          status: resp.status,
          headers,
          body,
          durationMs,
          fromCache,
        };

        this.ccResult.set(result);

        // Keep last 5 in history
        const newHistory = [...history, result].slice(-5);
        this.ccHistory.set(newHistory);
        this.ccRunning = false;
      },
      error: (err: HttpErrorResponse) => {
        this.ccRunning = false;
        console.error('Cache-Control fetch error', err);
      },
    });
  }

  get selectedDirectiveMeta(): DirectiveMeta {
    const meta = this.directives.find(d => d.key === this.selectedDirective()) ?? this.directives[0];
    const copy: Record<string, Pick<DirectiveMeta, 'explanation' | 'useCase'>> = {
      'max-age': {
        explanation: 'For the first 30 seconds, the cached response is fresh. The browser or CDN can use it directly without asking the server.',
        useCase: 'Good for public or static data that can safely stay the same for a short time.',
      },
      'no-cache': {
        explanation: 'The response may be saved, but before using it again the browser must ask the server if it is still fresh.',
        useCase: 'Good when old data is risky, but you still want 304 responses to avoid downloading the full body again.',
      },
      'no-store': {
        explanation: 'The response must not be saved in browser cache, CDN cache, or proxy cache. Every request must go back to the server.',
        useCase: 'Good for sensitive data like login, account, payment, or private user information.',
      },
      public: {
        explanation: 'For the first 60 seconds, browser, CDN, and proxy caches may all reuse this response.',
        useCase: 'Good for public data that is the same for every user, like categories, articles, or public config.',
      },
      private: {
        explanation: 'For the first 60 seconds, only this user\'s browser may reuse the response. CDNs and proxies must not store it.',
        useCase: 'Good for user-specific data that is okay to keep briefly in that user\'s own browser.',
      },
      swr: {
        explanation: 'For the first 10 seconds, the cached response is fresh. After that, it can still be used for 30 more seconds while the cache updates in the background.',
        useCase: 'Good for public lists, feeds, dashboards, or pages where instant response is more important than perfect freshness.',
      },
    };

    return { ...meta, ...(copy[meta.key] ?? {}) };
  }

  formatTime(ts: string): string {
    return new Date(ts).toLocaleTimeString();
  }

  // ── ETag methods ──────────────────────────────────────────────

  /**
   * Conditional GET using ETag/If-None-Match. The browser+XHR layer transparently
   * converts a real 304 into a 200 with the cached body, so we detect a "not
   * modified" outcome by comparing the version field against the previous body
   * when we sent an If-None-Match header.
   */
  fetchWithEtag(): void {
    this.etagRunning = true;
    const t0 = Date.now();
    const previousEtag = this.lastEtag();
    const previousBody = this.etagResult()?.body ?? null;

    // Send If-None-Match manually so the server actually receives the conditional
    // request and can return 304. Angular/browser surfaces it as 200 with cached
    // body — we detect the "304 happened" by comparing version numbers.
    const headers: Record<string, string> = {};
    if (previousEtag) headers['If-None-Match'] = previousEtag;

    this.http.get<{ data: string; version: number; etag: string; timestamp: string }>(
      `${this.base}/etag`,
      { observe: 'response' as const, headers },
    ).subscribe({
      next: (resp) => {
        const durationMs = Date.now() - t0;
        const etag = resp.headers.get('etag');
        if (etag) this.lastEtag.set(etag);

        // If the version hasn't changed AND we sent If-None-Match, a 304 occurred
        // at the network level (browser converted it back to 200 with cached body)
        const notModified = !!previousEtag && resp.body?.version === previousBody?.version;

        this.etagResult.set({
          status: notModified ? 304 : resp.status,
          etag,
          body: resp.body,
          durationMs,
        });
        this.etagRunning = false;
      },
      error: (err: HttpErrorResponse) => {
        const durationMs = Date.now() - t0;
        if (err.status === 304) {
          this.etagResult.set({ status: 304, etag: this.lastEtag(), body: null, durationMs });
        }
        this.etagRunning = false;
      },
    });
  }

  /** Bumps the server's resource version (new ETag) and auto-refetches to show the cache miss. */
  updateResource(): void {
    this.etagRunning = true;
    this.http.post<{ data: string; version: number; etag: string; timestamp: string }>(
      `${this.base}/etag/update`,
      {},
      { observe: 'response' as const },
    ).subscribe({
      next: (resp) => {
        const etag = resp.headers.get('etag');
        if (etag) this.lastEtag.set(etag);
        // Auto-fetch to show new ETag in action
        this.etagRunning = false;
        this.fetchWithEtag();
      },
      error: () => { this.etagRunning = false; },
    });
  }

  // ── Last-Modified methods ─────────────────────────────────────

  /**
   * Conditional GET using Last-Modified/If-Modified-Since. The browser auto-sends
   * the If-Modified-Since header on subsequent requests; a 304 from the server
   * surfaces here as the error branch (status 304).
   */
  fetchWithLm(): void {
    this.lmRunning = true;
    const t0 = Date.now();

    this.http.get<{ data: string; lastModified: string }>(
      `${this.base}/last-modified`,
      { observe: 'response' as const },
    ).subscribe({
      next: (resp) => {
        const durationMs = Date.now() - t0;
        const lastModified = resp.headers.get('last-modified');

        this.lmResult.set({
          status: resp.status,
          lastModified,
          body: resp.body,
          durationMs,
        });
        this.lmRunning = false;
      },
      error: (err: HttpErrorResponse) => {
        const durationMs = Date.now() - t0;
        if (err.status === 304) {
          this.lmResult.set({
            status: 304,
            lastModified: this.lmResult()?.lastModified ?? null,
            body: null,
            durationMs,
          });
        }
        this.lmRunning = false;
      },
    });
  }

  /** Updates the server's Last-Modified timestamp and refetches to invalidate the cache. */
  touchResource(): void {
    this.lmRunning = true;
    this.http.post<{ lastModified: string }>(
      `${this.base}/last-modified/touch`,
      {},
    ).subscribe({
      next: () => {
        this.lmRunning = false;
        this.fetchWithLm();
      },
      error: () => { this.lmRunning = false; },
    });
  }
}
