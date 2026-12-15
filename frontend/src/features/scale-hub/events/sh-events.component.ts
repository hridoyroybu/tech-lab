import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { PipelineView, ScaleApiService, describeError, money } from '../services/scale-api.service';
import { startPolling } from '../shared/poller';
import { SH_STYLES } from '../shared/scale-hub.styles';

/** Event pipeline: transactional outbox → relay → Redpanda → consumer (inbox, DLQ) → projection. */
@Component({
  selector: 'app-sh-events',
  standalone: true,
  imports: [DatePipe],
  template: `
    @if (error()) { <div class="sh-error">{{ error() }}</div> }
    <p class="sh-muted">
      Every payment state change writes an event row in the same database transaction (outbox). The relay publishes
      unpublished rows to Redpanda (at-least-once). The consumer records each event id in an inbox table in the same
      transaction as its update, so a re-delivered event is ignored; a malformed message goes to the dead-letter queue.
    </p>

    @if (view(); as v) {
      <div class="sh-grid">
        <div class="sh-card">
          <h3>Outbox (per shard node)</h3>
          <table class="sh-table">
            <tr><th>Node</th><th>Waiting</th><th>Oldest</th></tr>
            @for (o of v.outbox; track o.nodeId) {
              <tr><td>pg-shard-{{ o.nodeId }}</td>
                <td><span class="badge" [class.ok]="o.backlog === 0" [class.warn]="o.backlog > 0">{{ o.backlog }}</span></td>
                <td>{{ o.oldestUnpublishedSeconds === null ? '—' : o.oldestUnpublishedSeconds + ' s' }}</td></tr>
            }
          </table>
          <p class="sh-muted">A growing backlog means Redpanda or the relay is down. Payments keep working meanwhile.</p>
        </div>

        <div class="sh-card">
          <h3>Consumer</h3>
          @for (c of v.consumers; track c.consumer) {
            <dl class="sh-kv">
              <dt>Name</dt><dd>{{ c.consumer }}</dd>
              <dt>Applied</dt><dd>{{ c.processed }}</dd>
              <dt>Duplicates ignored</dt><dd>{{ c.duplicates }}</dd>
              <dt>Dead-lettered</dt><dd>{{ c.dead_lettered }}</dd>
              <dt>Last update</dt><dd>{{ c.updated_at | date:'HH:mm:ss' }}</dd>
            </dl>
          } @empty { <p class="sh-muted">Consumer hasn't started (is scale-events running?).</p> }
        </div>

        <div class="sh-card">
          <h3>Projection: payments by status</h3>
          <p class="sh-muted">Built only from events. SUCCEEDED must equal what the ledger credited.</p>
          <table class="sh-table">
            <tr><th>Status</th><th>Currency</th><th>Count</th><th>Amount</th></tr>
            @for (p of v.projection; track p.status + p.currency) {
              <tr><td><span class="badge" [class]="p.status">{{ p.status }}</span></td><td>{{ p.currency }}</td>
                <td>{{ p.transitions }}</td><td>{{ fmt(p.amount_minor, p.currency) }}</td></tr>
            }
          </table>
        </div>
      </div>

      <div class="sh-card" style="margin-top:1rem">
        <h3>Recent dead letters</h3>
        <table class="sh-table">
          <tr><th>When</th><th>Partition/offset</th><th>Error</th><th>Raw (start)</th></tr>
          @for (d of v.recentDeadLetters; track d.id) {
            <tr><td>{{ d.created_at | date:'HH:mm:ss' }}</td><td>{{ d.kafka_partition }}/{{ d.kafka_offset }}</td>
              <td>{{ d.error }}</td><td class="mono">{{ d.raw }}</td></tr>
          } @empty { <tr><td colspan="4" class="sh-muted">None. (The drill injects two on purpose.)</td></tr> }
        </table>
      </div>
    } @else if (!error()) { <p class="sh-muted">Loading…</p> }
  `,
  styles: [SH_STYLES],
})
export class ShEventsComponent {
  private api = inject(ScaleApiService);
  view = signal<PipelineView | null>(null);
  error = signal('');
  fmt = (minor: number, currency: string) => money(minor, currency);

  constructor() {
    startPolling(async () => {
      try { this.view.set(await this.api.pipeline()); this.error.set(''); } catch (err) { this.error.set(describeError(err)); }
    }, 2000);
  }
}
