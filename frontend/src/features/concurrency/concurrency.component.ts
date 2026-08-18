import { Component, signal, computed, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface OpResult {
  opId: string;
  mode: string;
  balanceBefore: number;
  balanceAfter: number;
  amount: number;
  durationMs: number;
  lockWaitMs?: number;
  lockAcquiredAfterMs?: number;
  retries?: number;
  version?: number;
  newVersion?: number;
  note: string;
  error?: string;
  seq: number;
}

@Component({
  selector: 'app-concurrency',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './concurrency.component.html',
  styleUrl: './concurrency.component.scss',
})
export class ConcurrencyComponent implements OnInit {
  activeTab = signal<'race' | 'locked' | 'optimistic'>('race');
  balance = signal<number>(1000);
  version = signal<number>(1);
  ops = signal<OpResult[]>([]);
  running = signal(false);
  concurrency = signal(5);
  amount = signal(100);
  expectedFinal = signal<number | null>(null);

  /** True when the final balance disagrees with the lost-update-free expected value — proof a race occurred. */
  raceDetected = computed(() => {
    const exp = this.expectedFinal();
    if (exp === null || this.ops().length === 0) return false;
    return this.balance() !== exp;
  });

  /** Inverse of raceDetected: locking or optimistic retries produced the mathematically correct result. */
  correctResult = computed(() => {
    const exp = this.expectedFinal();
    if (exp === null || this.ops().length === 0) return false;
    return this.balance() === exp;
  });

  constructor(private http: HttpClient) {}

  /** Pull the current balance/version on mount so the UI shows real server state. */
  ngOnInit(): void {
    this.loadState();
  }

  /** Refresh balance + version from the server (used after demos and reset). */
  loadState(): void {
    this.http
      .get<{ balance: number; version: number }>(
        `${environment.apiBaseUrl}/api/concurrency/state`,
      )
      .subscribe({
        next: data => {
          this.balance.set(data.balance);
          this.version.set(data.version);
        },
        error: () => {},
      });
  }

  reset(): void {
    this.http
      .post<{ balance: number; version: number }>(
        `${environment.apiBaseUrl}/api/concurrency/reset`,
        {},
      )
      .subscribe({
        next: data => {
          this.balance.set(data.balance);
          this.version.set(data.version);
          this.ops.set([]);
          this.expectedFinal.set(null);
        },
        error: () => {},
      });
  }

  setTab(tab: 'race' | 'locked' | 'optimistic'): void {
    this.activeTab.set(tab);
  }

  /**
   * Fires N concurrent withdrawals against the chosen strategy.
   *
   * Uses forkJoin so all requests are actually in flight at the same time
   * (not serialized). Each request has its own catchError so one failed
   * request (e.g. a 409 from optimistic-locking max retries) doesn't drop
   * the successful results from its siblings.
   *
   * The `expectedFinal` calculation (1000 - n*amt) is what the balance SHOULD
   * be if no lost updates happen — `raceDetected` compares against this.
   */
  runDemo(mode: 'race' | 'locked' | 'optimistic'): void {
    if (this.running()) return;
    this.running.set(true);
    this.ops.set([]);
    const n = this.concurrency();
    const amt = this.amount();
    this.expectedFinal.set(1000 - n * amt);

    // Fire ALL N requests simultaneously — real concurrency via forkJoin.
    // catchError per-request so a single 409 (optimistic max-retries) doesn't
    // swallow the successful results from the other concurrent requests.
    const requests = Array.from({ length: n }, (_, i) =>
      this.http
        .post<OpResult>(
          `${environment.apiBaseUrl}/api/concurrency/${mode}`,
          { amount: amt },
        )
        .pipe(
          map(r => ({ ...r, seq: i + 1 })),
          catchError(err => of({
            opId: `err-${i + 1}`,
            mode,
            balanceBefore: 0,
            balanceAfter: 0,
            amount: amt,
            durationMs: 0,
            note: '',
            error: err.error?.error ?? `Request ${i + 1} failed`,
            seq: i + 1,
          } as OpResult)),
        ),
    );

    forkJoin(requests).subscribe({
      next: results => {
        this.ops.set(results);
        this.loadState();
        this.running.set(false);
      },
      error: () => {
        this.loadState();
        this.running.set(false);
      },
    });
  }

  tabColor(mode: string): string {
    if (mode === 'race') return 'tab-red';
    if (mode === 'locked') return 'tab-green';
    return 'tab-blue';
  }

  /**
   * Detects a stale read: any op (other than the first) that read the same
   * pre-balance as the first op. Two requests seeing the identical starting
   * balance is the smoking gun for a lost-update race in `race` mode.
   */
  isStaleRead(op: OpResult): boolean {
    const ops = this.ops();
    if (ops.length === 0) return false;
    const first = ops[0];
    return op !== first && op.balanceBefore === first.balanceBefore;
  }

  /** Colors lock-wait badges: green = quick, amber = noticeable, red = contention. */
  lockWaitColor(ms: number): string {
    if (ms < 100) return '#22c55e';
    if (ms < 250) return '#f59e0b';
    return '#ef4444';
  }

  get concurrencyOptions(): number[] {
    return [2, 3, 4, 5, 6, 7, 8, 9, 10];
  }

  raceExpected(): number {
    return 1000 - this.concurrency() * this.amount();
  }

  raceLost(): number {
    const exp = this.expectedFinal();
    if (exp === null) return 0;
    return this.balance() - exp;
  }
}
