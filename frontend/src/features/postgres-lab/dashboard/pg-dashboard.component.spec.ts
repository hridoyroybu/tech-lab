// UNIT — PgDashboardComponent: loading, errors, scales and labels.
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { PgDashboardComponent } from './pg-dashboard.component';
import { PostgresLabApi } from '../postgres-lab.api';
import { sampleDashboard } from '../testing/fixtures';

describe('PgDashboardComponent', () => {
  let fixture: ComponentFixture<PgDashboardComponent>;
  let c: PgDashboardComponent;
  const api = { dashboard: jest.fn() };

  beforeEach(async () => {
    api.dashboard.mockReset().mockReturnValue(of(sampleDashboard()));
    await TestBed.configureTestingModule({
      imports: [PgDashboardComponent],
      providers: [{ provide: PostgresLabApi, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(PgDashboardComponent);
    c = fixture.componentInstance;
  });

  it('loads on every version change (the parent bumps it after writes)', () => {
    c.ngOnChanges();
    c.version = 1;
    c.ngOnChanges();
    expect(api.dashboard).toHaveBeenCalledTimes(2);
    expect(c.data?.kpis.openOrders).toBe(4);
    expect(c.loading).toBe(false);
  });

  it('renders KPIs into the page', () => {
    fixture.componentRef.setInput('version', 1);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('$20.3K');   // open value
    expect(text).toContain('SKU-KIT-OPS');
  });

  it('shows the backend error message, or a default one', () => {
    api.dashboard.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: { error: 'boom' } })));
    c.load();
    expect(c.error).toBe('boom');
    api.dashboard.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    c.load();
    expect(c.error).toBe('Could not load the dashboard.');
  });

  it('isEmpty only when there are no storages, products or orders', () => {
    c.load();
    expect(c.isEmpty).toBe(false);
    const empty = sampleDashboard();
    empty.storages = [];
    empty.stockHealth = [];
    empty.pipeline = empty.pipeline.map(p => ({ ...p, orders: 0 }));
    c.data = empty;
    expect(c.isEmpty).toBe(true);
  });

  it('chart scales: clean axis maximums and clamped percentages', () => {
    c.load();
    expect(c.ordersMax).toBe(5);      // max 4 → nice 5
    expect(c.unitsMax).toBe(1);       // all zero → 1
    expect(c.pipelineMax).toBe(4);
    expect(c.pct(5, 10)).toBe(50);
    expect(c.pct(20, 10)).toBe(100);
    expect(c.pct(-1, 10)).toBe(0);
    expect(c.pct(1, 0)).toBe(0);
    expect(c.segment(1, 4000)).toBe(1.2); // tiny but visible
    expect(c.segment(0, 4000)).toBe(0);
  });

  it('money labels shorten large numbers', () => {
    expect(c.money(950)).toBe('$950');
    expect(c.money(20310)).toBe('$20.3K');
    expect(c.money(2_500_000)).toBe('$2.5M');
  });

  it('severity and stock labels', () => {
    expect(c.severityLabel('critical')).toBe('Act now');
    expect(c.stockLabel('reorder')).toBe('Reorder');
    expect(c.stockIcon('ok')).toBe('✓');
  });

  it('toggleSql opens one SQL panel at a time', () => {
    c.toggleSql('pipeline');
    expect(c.openSql).toBe('pipeline');
    c.toggleSql('trend');
    expect(c.openSql).toBe('trend');
    c.toggleSql('trend');
    expect(c.openSql).toBeNull();
  });
});
