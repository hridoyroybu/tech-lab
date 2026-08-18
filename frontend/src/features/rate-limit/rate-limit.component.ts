import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AuthService } from '../../core/auth/auth.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

type Algorithm = 'token-bucket' | 'fixed-window' | 'sliding-window';

interface RequestLog {
  id: number;
  timestamp: Date;
  allowed: boolean;
  message: string;
  tokens?: number;       // token bucket
  count?: number;        // window algorithms
  limit?: number;
  retryAfterMs?: number;
}

interface BucketStatus { tokens: number; capacity: number; refillRate: number; }
interface WindowStatus { count: number; limit: number; windowMs: number; windowResetsIn?: number; }

@Component({
  selector: 'app-rate-limit',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './rate-limit.component.html',
  styleUrl: './rate-limit.component.scss',
})
export class RateLimitComponent implements OnInit, OnDestroy {

  activeAlgo: Algorithm = 'token-bucket';
  readonly algorithms: Algorithm[] = ['token-bucket', 'fixed-window', 'sliding-window'];

  // Unique client ID for this browser tab
  readonly clientId = `demo-${Math.random().toString(36).slice(2, 8)}`;

  // Per-algorithm logs
  logs: Record<Algorithm, RequestLog[]> = {
    'token-bucket': [],
    'fixed-window': [],
    'sliding-window': [],
  };

  // Status
  bucketStatus: BucketStatus = { tokens: 8, capacity: 8, refillRate: 2 };
  windowStatus: WindowStatus = { count: 0, limit: 6, windowMs: 10000 };

  loading = false;
  burstCount = 1;
  private logId = 0;
  private statusTimer?: ReturnType<typeof setInterval>;

  constructor(private http: HttpClient, private auth: AuthService) {}

  /** Poll bucket/window status every second so the gauge animates as tokens refill. */
  ngOnInit(): void {
    this.refreshStatus();
    this.statusTimer = setInterval(() => this.refreshStatus(), 1000);
  }

  /** Stop the status poller so it doesn't keep firing after navigation. */
  ngOnDestroy(): void {
    if (this.statusTimer) clearInterval(this.statusTimer);
  }

  private headers(): HttpHeaders {
    return new HttpHeaders({
      Authorization: `Bearer ${this.auth.getAccessToken() ?? ''}`,
      'x-demo-client': this.clientId,
    });
  }

  private api(path: string): string {
    return `${environment.apiBaseUrl}/api/rate-limit/${this.activeAlgo}/${path}`;
  }

  private statusApi(path: string): string {
    return `${environment.apiBaseUrl}/api/rate-limit/${this.activeAlgo}/${path}`;
  }

  refreshStatus(): void {
    this.http.get<BucketStatus | WindowStatus>(this.statusApi('status'), { headers: this.headers() })
      .subscribe({
        next: s => {
          if (this.activeAlgo === 'token-bucket') this.bucketStatus = s as BucketStatus;
          else this.windowStatus = s as WindowStatus;
        },
        error: () => {},
      });
  }

  /** Sends one request through the active limiter; 200s and 429s both feed the log so blocks are visible. */
  fireRequest(): void {
    this.loading = true;
    this.http.post<RequestLog>(this.api('request'), {}, { headers: this.headers() })
      .subscribe({
        next: (r: any) => {
          this.addLog({ ...r, allowed: true });
          this.refreshStatus();
          this.loading = false;
        },
        error: (e) => {
          const r = e.error ?? {};
          this.addLog({ ...r, allowed: false });
          this.refreshStatus();
          this.loading = false;
        },
      });
  }

  /** Fires N requests with an 80ms gap so the user can watch the limiter trip mid-burst. */
  async fireBurst(): Promise<void> {
    for (let i = 0; i < this.burstCount; i++) {
      this.fireRequest();
      await new Promise(r => setTimeout(r, 80));
    }
  }

  reset(): void {
    this.http.post(`${environment.apiBaseUrl}/api/rate-limit/${this.activeAlgo}/reset`, {}, { headers: this.headers() })
      .subscribe(() => {
        this.logs[this.activeAlgo] = [];
        this.refreshStatus();
      });
  }

  switchAlgo(algo: Algorithm): void {
    this.activeAlgo = algo;
    this.refreshStatus();
  }

  private addLog(data: any): void {
    const entry: RequestLog = {
      id: ++this.logId,
      timestamp: new Date(),
      allowed: data.allowed,
      message: data.message ?? (data.allowed ? 'Allowed' : '429 Too Many Requests'),
      tokens: data.tokens,
      count: data.count,
      limit: data.limit,
      retryAfterMs: data.retryAfterMs,
    };
    this.logs[this.activeAlgo] = [entry, ...this.logs[this.activeAlgo]].slice(0, 30);
  }

  get currentLogs(): RequestLog[] { return this.logs[this.activeAlgo]; }

  get allowedCount(): number { return this.currentLogs.filter(l => l.allowed).length; }
  get blockedCount(): number { return this.currentLogs.filter(l => !l.allowed).length; }

  algoLabel(a: Algorithm): string {
    return { 'token-bucket': 'Token Bucket', 'fixed-window': 'Fixed Window', 'sliding-window': 'Sliding Window' }[a];
  }

  algoIcon(a: Algorithm): string {
    return { 'token-bucket': '🪣', 'fixed-window': '🪟', 'sliding-window': '🌊' }[a];
  }

  bucketFillPercent(): number {
    return (this.bucketStatus.tokens / this.bucketStatus.capacity) * 100;
  }

  windowFillPercent(): number {
    return (this.windowStatus.count / this.windowStatus.limit) * 100;
  }

  windowResetsIn(): number {
    return Math.max(0, Math.ceil((this.windowStatus.windowResetsIn ?? 0) / 1000));
  }
}
