import { Component, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface ServerStats {
  cpu: number;
  memory: number;
  requests: number;
  timestamp: string;
}

interface LogEntry {
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
  ts: string;
}

type ActiveTab = 'stats' | 'logs' | 'countdown';

@Component({
  selector: 'app-sse',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent],
  templateUrl: './sse.component.html',
  styleUrl: './sse.component.scss',
})
export class SseComponent implements OnDestroy {
  // ── Tab ────────────────────────────────────────────────────────
  activeTab = signal<ActiveTab>('stats');

  // ── Live stats ─────────────────────────────────────────────────
  statsConnected  = signal(false);
  latestStats     = signal<ServerStats | null>(null);

  // ── Log stream ─────────────────────────────────────────────────
  logsConnected = signal(false);
  logs          = signal<LogEntry[]>([]);

  // ── Countdown ──────────────────────────────────────────────────
  countdownValue   = signal<number | null>(null);
  countdownDone    = signal(false);
  countdownRunning = signal(false);

  // ── Private EventSource handles ────────────────────────────────
  private statsEs:     EventSource | null = null;
  private logEs:       EventSource | null = null;
  private countdownEs: EventSource | null = null;

  // ── Stats ──────────────────────────────────────────────────────
  /**
   * Opens a Server-Sent Events stream of server metrics. Uses the default
   * `message` event since the backend sends unnamed events. Idempotent —
   * a second call while connected is a no-op.
   */
  connectStats(): void {
    if (this.statsEs) return;
    const es = new EventSource(`${environment.apiBaseUrl}/sse/live-stats`);
    this.statsEs = es;

    es.onopen = () => this.statsConnected.set(true);

    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as ServerStats;
        this.latestStats.set(data);
      } catch { /* ignore malformed */ }
    };

    es.onerror = () => this.statsConnected.set(false);
  }

  /** Closes the stats stream and clears the EventSource handle. */
  disconnectStats(): void {
    this.statsEs?.close();
    this.statsEs = null;
    this.statsConnected.set(false);
  }

  // ── Logs ───────────────────────────────────────────────────────
  /**
   * Opens an SSE stream listening for the named `log` event. Prepends new
   * entries and caps the rolling buffer at 50 items so the DOM doesn't grow
   * unbounded.
   */
  connectLogs(): void {
    if (this.logEs) return;
    const es = new EventSource(`${environment.apiBaseUrl}/sse/log-stream`);
    this.logEs = es;

    es.onopen = () => this.logsConnected.set(true);

    es.addEventListener('log', (evt: MessageEvent) => {
      try {
        const entry = JSON.parse(evt.data) as LogEntry;
        this.logs.update(prev => [entry, ...prev].slice(0, 50));
      } catch { /* ignore */ }
    });

    es.onerror = () => this.logsConnected.set(false);
  }

  disconnectLogs(): void {
    this.logEs?.close();
    this.logEs = null;
    this.logsConnected.set(false);
  }

  clearLogs(): void {
    this.logs.set([]);
  }

  // ── Countdown ──────────────────────────────────────────────────
  /**
   * Opens an SSE stream that emits named `tick` events until a final `done`
   * event, which closes the stream from the client side. Guards against
   * concurrent starts via the running flag.
   */
  startCountdown(): void {
    if (this.countdownRunning()) return;

    this.countdownDone.set(false);
    this.countdownValue.set(null);
    this.countdownRunning.set(true);

    const es = new EventSource(`${environment.apiBaseUrl}/sse/countdown`);
    this.countdownEs = es;

    es.addEventListener('tick', (evt: MessageEvent) => {
      try {
        const { count } = JSON.parse(evt.data) as { count: number };
        this.countdownValue.set(count);
      } catch { /* ignore */ }
    });

    es.addEventListener('done', () => {
      this.countdownDone.set(true);
      this.countdownRunning.set(false);
      es.close();
      this.countdownEs = null;
    });

    es.onerror = () => {
      this.countdownRunning.set(false);
      es.close();
      this.countdownEs = null;
    };
  }

  resetCountdown(): void {
    this.countdownEs?.close();
    this.countdownEs = null;
    this.countdownValue.set(null);
    this.countdownDone.set(false);
    this.countdownRunning.set(false);
  }

  // ── Progress helpers ───────────────────────────────────────────
  /** Maps the remaining count (10 → 0) onto a 0–100% progress bar value. */
  countdownProgress(): number {
    const v = this.countdownValue();
    if (v === null) return 0;
    return ((10 - v) / 10) * 100;
  }

  setTab(tab: ActiveTab): void {
    this.activeTab.set(tab);
  }

  // ── Lifecycle ──────────────────────────────────────────────────
  /** Closes any open EventSources so streams don't keep firing after navigation. */
  ngOnDestroy(): void {
    this.statsEs?.close();
    this.logEs?.close();
    this.countdownEs?.close();
  }
}
