import { Component, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface MetricsSnapshot {
  uptime: number;
  memoryMB: number;
  totalRequests: number;
  last60s: {
    count: number;
    errorCount: number;
    errorRate: number;
    avgDuration: number;
  };
  latency: { p50: number; p95: number; p99: number };
  statusBreakdown: Record<string, number>;
  topRoutes: { path: string; count: number; avgMs: number; errorRate: number }[];
  timeline: { second: number; count: number; errors: number }[];
}

interface TimelineBucket {
  second: number;
  count: number;
  errors: number;
}

type ActiveTab = 'overview' | 'requests' | 'latency' | 'routes';

@Component({
  selector: 'app-observability',
  standalone: true,
  imports: [CommonModule, DecimalPipe, PageHeaderComponent],
  templateUrl: './observability.component.html',
  styleUrl: './observability.component.scss',
})
export class ObservabilityComponent implements OnInit, OnDestroy {
  activeTab = signal<ActiveTab>('overview');
  metrics = signal<MetricsSnapshot | null>(null);
  connected = signal(false);
  timeline = signal<TimelineBucket[]>([]);

  firedCount = signal(0);
  firing = signal(false);

  private es: EventSource | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────
  /** Opens the metrics SSE stream as soon as the page mounts. */
  ngOnInit(): void {
    this.connect();
  }

  /** Closes the EventSource so the server stops pushing snapshots after navigation. */
  ngOnDestroy(): void {
    this.disconnect();
  }

  // ── SSE connection ─────────────────────────────────────────────
  /**
   * Subscribes to the server's metrics SSE feed. Each message is a full
   * MetricsSnapshot (not a delta) — the backend pushes once per second so the
   * dashboard re-renders smoothly without client-side bookkeeping.
   */
  connect(): void {
    if (this.es) return;
    const es = new EventSource(`${environment.apiBaseUrl}/metrics/stream`);
    this.es = es;

    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as MetricsSnapshot;
        this.metrics.set(data);
        this.timeline.set(data.timeline);
        this.connected.set(true);
      } catch { /* ignore malformed */ }
    };

    es.onerror = () => this.connected.set(false);
  }

  disconnect(): void {
    this.es?.close();
    this.es = null;
    this.connected.set(false);
  }

  // ── Tab navigation ─────────────────────────────────────────────
  setTab(tab: ActiveTab): void {
    this.activeTab.set(tab);
  }

  // ── SVG chart helpers ──────────────────────────────────────────
  /**
   * Builds an SVG polyline `points` string for the request-rate spark line.
   * Bucket count is normalized to the max so peaks always touch the top of
   * the chart. Chart area is 380px wide / 70px tall with 5px top padding.
   */
  timelinePoints(data: TimelineBucket[]): string {
    if (data.length === 0) return '';
    const maxCount = Math.max(...data.map(b => b.count), 1);
    return data
      .map((b, i) => {
        const x = i * (380 / 59);
        const y = 70 - (b.count / maxCount) * 65;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  /** Same projection as timelinePoints, but plotting error counts onto its own scale. */
  errorPoints(data: TimelineBucket[]): string {
    if (data.length === 0) return '';
    const maxErrors = Math.max(...data.map(b => b.errors), 1);
    return data
      .map((b, i) => {
        const x = i * (380 / 59);
        const y = 70 - (b.errors / maxErrors) * 65;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  // ── Format helpers ─────────────────────────────────────────────
  formatUptime(s: number): string {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    return `${h}h ${m}m ${sec}s`;
  }

  /** Traffic-light color for overall service health based on rolling error rate. */
  healthColor(): string {
    const rate = this.metrics()?.last60s.errorRate ?? 0;
    if (rate > 10) return '#ef4444';
    if (rate > 5)  return '#f59e0b';
    return '#22c55e';
  }

  latencyColor(ms: number): string {
    if (ms < 100) return '#22c55e';
    if (ms < 500) return '#f59e0b';
    return '#ef4444';
  }

  routeAvgColor(ms: number): string {
    if (ms < 50)  return '#22c55e';
    if (ms < 200) return '#f59e0b';
    return '#ef4444';
  }

  errorRateClass(rate: number): string {
    if (rate < 1)  return 'rate--good';
    if (rate < 10) return 'rate--warn';
    return 'rate--bad';
  }

  statusPct(key: string): number {
    const m = this.metrics();
    if (!m) return 0;
    const total = Object.values(m.statusBreakdown).reduce((a, b) => a + b, 0);
    if (total === 0) return 0;
    return ((m.statusBreakdown[key] ?? 0) / total) * 100;
  }

  latencyBarPct(ms: number): number {
    const p99 = this.metrics()?.latency.p99 ?? 0;
    if (p99 === 0) return 0;
    return Math.min((ms / p99) * 100, 100);
  }

  // ── Generate Traffic ───────────────────────────────────────────
  /**
   * Fires 10 sequential health-check requests so the user can see the
   * timeline / counters move in real time. Sequential (not Promise.all) so
   * the progress counter updates incrementally.
   */
  async fireRequests(): Promise<void> {
    if (this.firing()) return;
    this.firing.set(true);
    this.firedCount.set(0);

    const endpoints = ['/health', '/health', '/health', '/health', '/health',
                       '/health', '/health', '/health', '/health', '/health'];

    for (const ep of endpoints) {
      try {
        await fetch(`${environment.apiBaseUrl}${ep}`);
      } catch { /* ignore */ }
      this.firedCount.update(n => n + 1);
    }

    this.firing.set(false);
  }
}
