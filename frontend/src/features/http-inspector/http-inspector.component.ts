import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';

interface Preset {
  label: string;
  method: HttpMethod;
  endpoint: string;
  description: string;
  category: string;
  body?: string;
}

interface ResponseData {
  status: number;
  statusText: string;
  headers: { key: string; value: string }[];
  body: string;
  durationMs: number;
  note?: string;
}

@Component({
  selector: 'app-http-inspector',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './http-inspector.component.html',
  styleUrl: './http-inspector.component.scss',
})
export class HttpInspectorComponent {
  @Input() compact = false;

  private readonly base = `${environment.apiBaseUrl}/api/http-demo`;

  // ── Presets ──────────────────────────────────────────────────
  readonly presets: Preset[] = [
    // 2xx
    { label: '200 OK',        method: 'GET',  endpoint: '/200', description: 'Standard success for GET', category: '2xx' },
    { label: '201 Created',   method: 'POST', endpoint: '/201', description: 'Resource successfully created', category: '2xx', body: '{"name":"New Item","value":42}' },
    { label: '204 No Content',method: 'GET',  endpoint: '/204', description: 'Success with empty body', category: '2xx' },
    // 3xx
    { label: '301 Followed',  method: 'GET',  endpoint: '/301', description: 'Real redirect: browser follows Location, so JavaScript sees final 200', category: '3xx' },
    { label: '302 Followed',  method: 'GET',  endpoint: '/302', description: 'Real redirect: browser follows Location, so JavaScript sees final 200', category: '3xx' },
    // 4xx
    { label: '400 Bad Request',  method: 'GET', endpoint: '/400', description: 'Malformed request', category: '4xx' },
    { label: '401 Unauthorized', method: 'GET', endpoint: '/401', description: 'Missing credentials', category: '4xx' },
    { label: '403 Forbidden',    method: 'GET', endpoint: '/403', description: 'Authenticated but no permission', category: '4xx' },
    { label: '404 Not Found',    method: 'GET', endpoint: '/404', description: 'Resource does not exist', category: '4xx' },
    { label: '422 Unprocessable',method: 'POST',endpoint: '/422', description: 'Valid syntax, bad semantics', category: '4xx', body: '{"end_date":"2020-01-01","start_date":"2025-01-01"}' },
    { label: '429 Rate Limited', method: 'GET', endpoint: '/429', description: 'Too many requests', category: '4xx' },
    // 5xx
    { label: '500 Server Error', method: 'GET', endpoint: '/500', description: 'Unhandled server exception', category: '5xx' },
    { label: '503 Unavailable',  method: 'GET', endpoint: '/503', description: 'Service temporarily down', category: '5xx' },
    // Special
    { label: '⏱ Slow (2s)',     method: 'GET', endpoint: '/slow',    description: 'Artificial 2-second delay', category: 'special' },
    { label: '🔁 Echo',          method: 'POST',endpoint: '/echo',    description: 'Mirrors your request back', category: 'special', body: '{"hello":"world"}' },
    { label: '📋 Headers',       method: 'GET', endpoint: '/headers', description: 'Custom response headers', category: 'special' },
  ];

  readonly categories = ['2xx', '3xx', '4xx', '5xx', 'special'];

  // ── Request state ────────────────────────────────────────────
  selectedPreset: Preset = this.presets[0];
  customBody = '';
  running = false;
  response: ResponseData | null = null;
  activeTab: 'body' | 'headers' = 'body';

  // ── Status code reference ────────────────────────────────────
  readonly statusRef = [
    { range: '1xx', name: 'Informational', color: '#64748b', desc: 'Temporary progress messages. The final response is still coming, but the server is telling the client how to proceed.', examples: '100 Continue, 101 Switching Protocols' },
    { range: '2xx', name: 'Success',       color: '#16a34a', desc: 'The request was accepted and processed. Success does not always mean there is a body; 204 intentionally returns none.', examples: '200 OK, 201 Created, 204 No Content' },
    { range: '3xx', name: 'Redirection',   color: '#2563eb', desc: 'The client needs another request, usually to a different URL or to reuse a cached representation.', examples: '301 Moved Permanently, 302 Found, 304 Not Modified' },
    { range: '4xx', name: 'Client Error',  color: '#d97706', desc: 'The server understood the request, but something about the caller, input, permissions, or target resource is wrong.', examples: '400 Bad Request, 401 Unauthorized, 404 Not Found, 429 Too Many Requests' },
    { range: '5xx', name: 'Server Error',  color: '#dc2626', desc: 'The request looked valid, but the server or an upstream dependency failed. Clients can often retry later, especially for 502/503/504.', examples: '500 Internal Server Error, 502 Bad Gateway, 503 Unavailable' },
  ];

  // ── Methods reference ────────────────────────────────────────
  readonly methodsRef = [
    { method: 'GET',    safe: true,  idempotent: true,  body: false, desc: 'Retrieve a representation of a resource. It should not change server state and can be cached, prefetched, bookmarked, and safely retried.' },
    { method: 'POST',   safe: false, idempotent: false, body: true,  desc: 'Create a resource, submit a command, or trigger processing. Calling it twice may create two orders or charge twice unless you add an idempotency key.' },
    { method: 'PUT',    safe: false, idempotent: true,  body: true,  desc: 'Replace the full resource at a known URL. Sending the same body repeatedly should leave the resource in the same final state.' },
    { method: 'PATCH',  safe: false, idempotent: false, body: true,  desc: 'Apply a partial change. Whether it is idempotent depends on the patch design; "set name" is repeatable, "increment count" is not.' },
    { method: 'DELETE', safe: false, idempotent: true,  body: false, desc: 'Remove a resource. The first call deletes it; later calls should still mean the resource is gone, even if the status differs.' },
    { method: 'HEAD',   safe: true,  idempotent: true,  body: false, desc: 'Same metadata as GET but without the response body. Used to check existence, size, type, caching, or last-modified time cheaply.' },
    { method: 'OPTIONS',safe: true,  idempotent: true,  body: false, desc: 'Ask what communication options are supported. Browsers use it automatically for CORS preflight before certain cross-origin requests.' },
  ];

  constructor(private http: HttpClient) {}

  selectPreset(p: Preset): void {
    this.selectedPreset = p;
    this.customBody = p.body ?? '';
    this.response = null;
  }

  presetsByCategory(cat: string): Preset[] {
    return this.presets.filter(p => p.category === cat);
  }

  /**
   * Issues the chosen HTTP method against the demo endpoint, then captures
   * status / headers / body / latency. Both success and error branches feed
   * the same `response` shape so the UI can render either uniformly.
   */
  sendRequest(): void {
    this.running = true;
    this.response = null;
    const t0 = Date.now();

    const url = `${this.base}${this.selectedPreset.endpoint}`;
    const body = this.customBody.trim() ? this.tryParseJson(this.customBody) : undefined;

    this.http.request(this.selectedPreset.method, url, {
      body,
      observe: 'response',
      responseType: 'text',
    }).subscribe({
      next: (resp) => {
        this.response = {
          status: resp.status,
          statusText: resp.statusText,
          headers: resp.headers.keys().map(k => ({ key: k, value: resp.headers.get(k) ?? '' })),
          body: this.tryPrettyJson(resp.body ?? ''),
          durationMs: Date.now() - t0,
          note: this.selectedPreset.endpoint === '/301' || this.selectedPreset.endpoint === '/302'
            ? 'Browser followed the redirect automatically. The original 3xx happened before JavaScript received this final response.'
            : undefined,
        };
        this.running = false;
        this.activeTab = 'body';
      },
      error: (err: HttpErrorResponse) => {
        this.response = {
          status: err.status,
          statusText: err.statusText,
          headers: [],
          body: err.status === 0
            ? '(network error or CORS block — check DevTools console)'
            : this.tryPrettyJson(typeof err.error === 'string' ? err.error : JSON.stringify(err.error)),
          durationMs: Date.now() - t0,
        };
        this.running = false;
        this.activeTab = 'body';
      },
    });
  }

  get statusColor(): string {
    if (!this.response) return '#94a3b8';
    const s = this.response.status;
    if (s < 300) return '#16a34a';
    if (s < 400) return '#2563eb';
    if (s < 500) return '#d97706';
    return '#dc2626';
  }

  get statusClass(): string {
    if (!this.response) return '';
    const s = this.response.status;
    if (s < 300) return 'status-2xx';
    if (s < 400) return 'status-3xx';
    if (s < 500) return 'status-4xx';
    return 'status-5xx';
  }

  private tryParseJson(text: string): unknown {
    try { return JSON.parse(text); } catch { return text; }
  }

  private tryPrettyJson(text: string): string {
    try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
  }
}
