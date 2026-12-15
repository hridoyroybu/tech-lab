import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Dashboard, PostgresLabApi, Severity, StockStatus } from '../postgres-lab.api';

type SqlKey = keyof Dashboard['sql'];

/**
 * Operations dashboard: KPIs, insights, charts and analysis tables.
 * Every widget maps to one SQL query; "SQL" on a card shows it.
 * Charts are plain HTML (no chart library) following fixed mark specs:
 * bars <= 16px thick, 4px rounded data end, 2px gaps, hairline grid.
 */
@Component({
  selector: 'app-pg-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pg-dashboard.component.html',
  styleUrl: './pg-dashboard.component.scss',
})
export class PgDashboardComponent implements OnChanges {
  /** Bumped by the parent whenever lab data changes, so we reload. */
  @Input() version = 0;

  data: Dashboard | null = null;
  loading = false;
  error: string | null = null;
  openSql: SqlKey | null = null;
  trendTable = false;
  tip: { x: number; y: number; lines: string[] } | null = null;

  constructor(private api: PostgresLabApi) {}

  ngOnChanges(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.api.dashboard().subscribe({
      next: d => { this.data = d; this.loading = false; this.error = null; },
      error: (e: HttpErrorResponse) => {
        this.loading = false;
        this.error = e?.error?.error ?? 'Could not load the dashboard.';
      },
    });
  }

  toggleSql(key: SqlKey): void {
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

  money(n: number): string {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `$${(n / 1_000).toFixed(1)}K`;
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  }

  num(n: number): string {
    return new Intl.NumberFormat('en-US').format(n);
  }

  day(iso: string): string {
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  weekday(iso: string): string {
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'narrow' });
  }

  time(iso: string): string {
    return new Date(iso).toLocaleTimeString();
  }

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
