import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

type ScenarioKey = 'open' | 'restricted' | 'credentialed';
type RequestStatus = 'idle' | 'loading' | 'success' | 'blocked';

interface ScenarioResult {
  status: RequestStatus;
  data: string;
  headers: { key: string; value: string }[];
  error: string;
  durationMs: number;
}

interface Scenario {
  key: ScenarioKey;
  label: string;
  icon: string;
  endpoint: string;
  description: string;
  corsHeader: string;
  use: string;
}

@Component({
  selector: 'app-cors',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent],
  templateUrl: './cors.component.html',
  styleUrl: './cors.component.scss',
})
export class CorsComponent {
  readonly scenarios: Scenario[] = [
    {
      key: 'open',
      label: 'Open (wildcard)',
      icon: '🌍',
      endpoint: '/cors-demo/open',
      description: 'The server sets Access-Control-Allow-Origin: *, so browser JavaScript from any origin may read this response. This is fine for truly public data, but dangerous for anything personalized or sensitive.',
      corsHeader: 'Access-Control-Allow-Origin: *',
      use: 'Public APIs, CDN assets, fonts, and documentation JSON. Never use for account data, admin APIs, or credentialed requests.',
    },
    {
      key: 'restricted',
      label: 'Restricted (blocked)',
      icon: '🚫',
      endpoint: '/cors-demo/restricted',
      description: 'The server sends no CORS permission headers. The HTTP response still comes back, but the browser refuses to expose it to frontend JavaScript because the calling origin was not allowed.',
      corsHeader: '(none)',
      use: 'Same-origin browser calls and server-to-server calls. Backend jobs, curl, Postman, and internal services are unaffected because CORS is a browser rule.',
    },
    {
      key: 'credentialed',
      label: 'Credentialed',
      icon: '🔐',
      endpoint: '/cors-demo/credentialed',
      description: 'Requests that include cookies or Authorization need an exact allowed origin plus Access-Control-Allow-Credentials: true. The browser may first send OPTIONS to verify methods and headers before it sends the real request.',
      corsHeader: 'Access-Control-Allow-Origin: <exact origin>\nAccess-Control-Allow-Credentials: true',
      use: 'Authenticated browser APIs. Echo only trusted origins, set credentials deliberately, and still enforce authentication and authorization on the server.',
    },
  ];

  results: Record<ScenarioKey, ScenarioResult> = {
    open: { status: 'idle', data: '', headers: [], error: '', durationMs: 0 },
    restricted: { status: 'idle', data: '', headers: [], error: '', durationMs: 0 },
    credentialed: { status: 'idle', data: '', headers: [], error: '', durationMs: 0 },
  };

  // Code snippets (bound via [textContent] to avoid Angular parsing)
  readonly corsHeadersCode = `// Express — global CORS middleware
app.use(cors({
  origin: 'http://localhost:4200',
  credentials: true,
}));`.trim();

  readonly preflightCode = `// Browser automatically sends before credentialed requests:
OPTIONS /cors-demo/credentialed HTTP/1.1
Origin: http://localhost:4200
Access-Control-Request-Method: GET
Access-Control-Request-Headers: Authorization

// Server must respond:
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:4200
Access-Control-Allow-Credentials: true
Access-Control-Allow-Methods: GET, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type
Access-Control-Max-Age: 86400`.trim();

  readonly fetchCode = `// Simple request (no preflight)
fetch('http://api.example.com/data')
  .then(r => r.json());

// Credentialed request (triggers preflight)
fetch('http://api.example.com/me', {
  credentials: 'include',         // send cookies
  headers: { Authorization: 'Bearer ...' },
});`.trim();

  readonly projectCode = `// backend/src/index.ts
// CORS demo routes registered BEFORE global cors():
app.use('/cors-demo', corsDemoRouter);

// Global cors() — applies to /api, /auth, /health
app.use(cors({
  origin: config.FRONTEND_URL,   // 'http://localhost:4200'
  credentials: true,
}));`.trim();

  constructor(private http: HttpClient) {}

  /**
   * Issues the GET for a given CORS scenario and records the response (or the
   * browser-level CORS rejection, which surfaces as status 0). Credentialed
   * scenarios pass withCredentials and rely on the auth interceptor to attach
   * the JWT, which forces a preflight.
   */
  request(key: ScenarioKey): void {
    const scenario = this.scenarios.find(s => s.key === key)!;
    const url = `${environment.apiBaseUrl}${scenario.endpoint}`;

    this.results[key] = { status: 'loading', data: '', headers: [], error: '', durationMs: 0 };
    const t0 = Date.now();

    // Credentialed sends withCredentials + the real JWT via the auth interceptor.
    // The Authorization header is non-simple, so the browser fires a preflight OPTIONS first.
    const opts = key === 'credentialed'
      ? { withCredentials: true, observe: 'response' as const }
      : { observe: 'response' as const };

    this.http.get<Record<string, unknown>>(url, opts).subscribe({
      next: (resp) => {
        const durationMs = Date.now() - t0;
        const corsKeys = ['access-control-allow-origin', 'access-control-allow-credentials', 'access-control-allow-methods'];
        const headers = corsKeys
          .map(k => ({ key: k, value: resp.headers.get(k) ?? '' }))
          .filter(h => h.value);

        this.results[key] = {
          status: 'success',
          data: JSON.stringify(resp.body, null, 2),
          headers,
          error: '',
          durationMs,
        };
      },
      error: (err: HttpErrorResponse) => {
        this.results[key] = {
          status: 'blocked',
          data: '',
          headers: [],
          error: err.status === 0
            ? 'Browser blocked the request — no CORS headers present on the server response. Check DevTools → Console for the full error.'
            : `HTTP ${err.status}: ${err.message}`,
          durationMs: Date.now() - t0,
        };
      },
    });
  }

  isIdle(key: ScenarioKey): boolean { return this.results[key].status === 'idle'; }
  isLoading(key: ScenarioKey): boolean { return this.results[key].status === 'loading'; }
  isSuccess(key: ScenarioKey): boolean { return this.results[key].status === 'success'; }
  isBlocked(key: ScenarioKey): boolean { return this.results[key].status === 'blocked'; }
}
