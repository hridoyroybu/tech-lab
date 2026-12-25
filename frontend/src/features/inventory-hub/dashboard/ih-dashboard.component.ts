import { Component, effect } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { describeError, InventoryApi } from '../data/inventory.api';
import { Dashboard, Severity, StockHealthRow, StockStatus } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';

const ROWS = 15;

/**
 * Operations dashboard: what needs attention, key numbers, charts and tables.
 * "SQL" on a card shows the query each shard runs; the service adds the answers.
 * Charts are plain HTML (no chart library) following fixed mark specs:
 * bars <= 16px thick, 4px rounded data end, 2px gaps, hairline grid.
 */
@Component({
  selector: 'app-ih-dashboard',
  standalone: true,
  imports: [RouterLink, HelpComponent],
  templateUrl: './ih-dashboard.component.html',
  styleUrl: './ih-dashboard.component.scss',
})
export class InventoryDashboardComponent {
  readonly f = format;
  data: Dashboard | null = null;
  loading = false;
  error: string | null = null;
  openSql: string | null = null;
  onlyProblems = true;
  showAll = false;
  trendTable = false;
  tip: { x: number; y: number; lines: string[] } | null = null;

  constructor(private api: InventoryApi, state: InventoryState) {
    // Loads now, and again whenever an import finishes.
    effect(() => { state.version(); this.load(); }, { allowSignalWrites: true });
  }

  load(): void {
    this.loading = true;
    this.api.dashboard().subscribe({
      next: d => { this.data = d; this.loading = false; this.error = null; },
      error: (e: HttpErrorResponse) => {
        this.loading = false;
        this.error = describeError(e);
      },
    });
  }

  toggleSql(key: string): void {
    this.openSql = this.openSql === key ? null : key;
  }

  // ── tooltip ────────────────────────────────────────────────

  showTip(event: MouseEvent, ...lines: string[]): void {
    this.tip = { x: event.clientX + 14, y: event.clientY + 14, lines };
  }

  hideTip(): void {
    this.tip = null;
  }

  // ── scales ─────────────────────────────────────────────────

  get isEmpty(): boolean {
    const d = this.data;
    return !!d && !d.storages.length && !d.stockHealth.length && d.pipeline.every(p => p.orders === 0);
  }

  get stockRows(): StockHealthRow[] {
    const rows = this.data?.stockHealth ?? [];
    return this.onlyProblems ? rows.filter(r => r.status !== 'ok') : rows;
  }

  get visibleStockRows(): StockHealthRow[] { return this.showAll ? this.stockRows : this.stockRows.slice(0, ROWS); }

  get pipelineMax(): number {
    return Math.max(1, ...(this.data?.pipeline.map(p => p.orders) ?? []));
  }

  get customerMax(): number {
    return Math.max(1, ...(this.data?.customers.map(c => c.value) ?? []));
  }

  get ordersMax(): number {
    return niceMax(Math.max(0, ...(this.data?.trend.map(t => t.ordersCreated) ?? [])));
  }

  get unitsMax(): number {
    return niceMax(Math.max(0, ...(this.data?.trend.flatMap(t => [t.unitsReceived, t.unitsShipped]) ?? [])));
  }

  pct(value: number, max: number): number {
    return max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  }

  /** Segment width in % of capacity; tiny non-zero values stay visible. */
  segment(value: number, capacity: number): number {
    if (value <= 0 || capacity <= 0) return 0;
    return Math.max(1.2, (value / capacity) * 100);
  }

  // ── labels ─────────────────────────────────────────────────

  severityLabel(s: Severity): string {
    return { critical: 'Act now', warning: 'Watch', info: 'Info', good: 'All good' }[s];
  }

  severityIcon(s: Severity): string {
    return { critical: '!', warning: '▲', info: 'i', good: '✓' }[s];
  }

  stockLabel(s: StockStatus): string {
    return { short: 'Short', reorder: 'Reorder', ok: 'OK' }[s];
  }

  stockIcon(s: StockStatus): string {
    return { short: '!', reorder: '▲', ok: '✓' }[s];
  }
}

/** Rounds an axis maximum up to 1, 2, 5 x 10^n so the top gridline is a clean number. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
