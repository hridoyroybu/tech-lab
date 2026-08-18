import { Component, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface UpstreamInfo {
  id: string;
  port: number;
  weight: number;
  healthy: boolean;
  requestCount: number;
  activeConnections: number;
  avgResponseMs: number;
  totalRequests: number;
  errors: number;
}

interface RequestResult {
  serverId: string;
  port: number;
  requestCount: number;
  responseTimeMs: number;
  proxyLatencyMs: number;
  algorithm: string;
  chosenServer: string;
  timestamp: string;
  error?: string;
}

@Component({
  selector: 'app-load-balancing',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './load-balancing.component.html',
  styleUrl: './load-balancing.component.scss',
})
export class LoadBalancingComponent implements OnInit, OnDestroy {
  algorithm = signal<string>('round-robin');
  upstreams = signal<UpstreamInfo[]>([]);
  recentResults = signal<RequestResult[]>([]);
  firing = signal(false);
  burstCount = signal(10);
  lastHit = signal<string>('');

  /** Tallies how many of the recent 30 requests hit each upstream (A/B/C). */
  distribution = computed(() => {
    const results = this.recentResults();
    const counts: Record<string, number> = { A: 0, B: 0, C: 0 };
    for (const r of results) {
      if (r.chosenServer && counts[r.chosenServer] !== undefined) {
        counts[r.chosenServer]++;
      }
    }
    return counts;
  });

  distributionPct = computed(() => {
    const d = this.distribution();
    const total = d['A'] + d['B'] + d['C'];
    if (total === 0) return { A: 0, B: 0, C: 0 };
    return {
      A: Math.round((d['A'] / total) * 100),
      B: Math.round((d['B'] / total) * 100),
      C: Math.round((d['C'] / total) * 100),
    };
  });

  selectedAlgoDesc = computed(() => {
    const found = this.algorithms.find(a => a.value === this.algorithm());
    return found?.desc ?? '';
  });

  private pollingInterval: ReturnType<typeof setInterval> | null = null;

  readonly algorithms = [
    { value: 'round-robin',        label: 'Round Robin',        desc: 'Cycles through servers sequentially. nginx default.' },
    { value: 'weighted',           label: 'Weighted',           desc: 'Server A gets 3x traffic, B 2x, C 1x. Reflects capacity.' },
    { value: 'least-connections',  label: 'Least Connections',  desc: 'Always picks the server with fewest active connections.' },
    { value: 'random',             label: 'Random',             desc: 'Picks a healthy server at random. Simple but effective.' },
    { value: 'ip-hash',            label: 'IP Hash',            desc: 'Same client always hits same server (sticky sessions).' },
  ];

  constructor(private http: HttpClient) {}

  /** Initial fetch + 1.5s polling so upstream health/counters stay live. */
  ngOnInit(): void {
    this.loadUpstreams();
    this.pollingInterval = setInterval(() => this.loadUpstreams(), 1500);
  }

  /** Clears the polling interval so we don't keep hitting /upstreams after the page is gone. */
  ngOnDestroy(): void {
    if (this.pollingInterval !== null) {
      clearInterval(this.pollingInterval);
    }
  }

  loadUpstreams(): void {
    this.http
      .get<UpstreamInfo[]>(`${environment.apiBaseUrl}/api/lb/upstreams`)
      .subscribe({ next: data => this.upstreams.set(data), error: () => {} });
  }

  /**
   * Sends a single proxied request and pushes the result onto the rolling
   * list (capped at 30). Flashes `lastHit` for 600ms so the matching upstream
   * card pulses in the UI.
   */
  fireRequest(): Promise<void> {
    return new Promise(resolve => {
      this.http
        .get<RequestResult>(`${environment.apiBaseUrl}/api/lb/request?algorithm=${this.algorithm()}`)
        .subscribe({
          next: result => {
            result.timestamp = new Date().toISOString();
            this.recentResults.update(prev => [result, ...prev].slice(0, 30));
            this.lastHit.set(result.chosenServer ?? result.serverId ?? '');
            setTimeout(() => this.lastHit.set(''), 600);
            resolve();
          },
          error: (err) => {
            const errResult: RequestResult = {
              serverId: '',
              port: 0,
              requestCount: 0,
              responseTimeMs: 0,
              proxyLatencyMs: 0,
              algorithm: this.algorithm(),
              chosenServer: '',
              timestamp: new Date().toISOString(),
              error: err?.error?.error ?? 'Request failed',
            };
            this.recentResults.update(prev => [errResult, ...prev].slice(0, 30));
            resolve();
          },
        });
    });
  }

  /**
   * Fires `burstCount` requests sequentially with a 50ms gap. Sequential is
   * intentional — it lets the user watch each pulse propagate to the upstream
   * cards, and makes the chosen algorithm's pattern visible (round-robin
   * cycles cleanly, least-connections clumps, etc.).
   */
  async fireBurst(): Promise<void> {
    if (this.firing()) return;
    this.firing.set(true);
    const count = this.burstCount();
    for (let i = 0; i < count; i++) {
      await this.fireRequest();
      await new Promise(r => setTimeout(r, 50));
    }
    this.firing.set(false);
  }

  toggleUpstream(id: string): void {
    this.http
      .post(`${environment.apiBaseUrl}/api/lb/upstreams/${id}/toggle`, {})
      .subscribe({ next: () => this.loadUpstreams(), error: () => {} });
  }

  resetStats(): void {
    this.http
      .post(`${environment.apiBaseUrl}/api/lb/upstreams/reset`, {})
      .subscribe({
        next: () => {
          this.recentResults.set([]);
          this.loadUpstreams();
        },
        error: () => {},
      });
  }

  setAlgorithm(value: string): void {
    this.algorithm.set(value);
  }

  responseTimeColor(ms: number): string {
    if (ms < 80) return '#22c55e';
    if (ms < 150) return '#f59e0b';
    return '#ef4444';
  }

  serverColor(id: string): string {
    const map: Record<string, string> = { A: '#3b82f6', B: '#8b5cf6', C: '#06b6d4' };
    return map[id] ?? '#6b7280';
  }

  relativeTime(ts: string): string {
    const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (diff < 5) return 'just now';
    if (diff < 60) return `${diff}s ago`;
    return `${Math.floor(diff / 60)}m ago`;
  }
}
