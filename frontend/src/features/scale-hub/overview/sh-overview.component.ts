import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Invariants, PipelineView, Ready, ScaleApiService, describeError, money } from '../services/scale-api.service';
import { startPolling } from '../shared/poller';
import { SH_STYLES } from '../shared/scale-hub.styles';

/**
 * Control center: live health of every scale-hub piece, read from the real
 * services every 2 s (nothing here is simulated).
 */
@Component({
  selector: 'app-sh-overview',
  standalone: true,
  imports: [RouterLink],
  template: `
    <p class="sh-muted">
      Real services in Docker (profile <code>scale</code>): 2 API replicas behind HAProxy, 2 Postgres shard nodes,
      a mock card processor, a reconciler, Redpanda with an outbox relay and a consumer.
      Start them with <code>docker compose --profile scale up -d --build scale-lb scale-reconciler scale-events</code>.
    </p>

    @if (error()) { <div class="sh-error">{{ error() }}</div> }

    <div class="flow sh-card">
      <h3>Request path</h3>
      <div class="flow-row">
        <span class="node ok">Browser</span><span class="arrow">→</span>
        <span class="node ok">Gateway /scale<br><small>JWT → HMAC v2</small></span><span class="arrow">→</span>
        <span class="node" [class.ok]="ready()?.status === 'ready'" [class.bad]="ready() && ready()!.status !== 'ready'">HAProxy<br><small>leastconn</small></span><span class="arrow">→</span>
        <span class="node-group">
          @for (r of replicas(); track r.name) {
            <span class="node" [class.ok]="r.share > 0">{{ r.name }}<br><small>{{ r.share }}% of last {{ servedBy().length }}</small></span>
          }
        </span><span class="arrow">→</span>
        <span class="node-group">
          @for (n of invariants()?.nodes ?? []; track n.nodeId) {
            <span class="node" [class.ok]="!hasViolation(n.nodeId)" [class.bad]="hasViolation(n.nodeId)">pg-shard-{{ n.nodeId }}<br><small>{{ n['succeeded_count'] }} paid</small></span>
          }
        </span>
      </div>
      <div class="flow-row">
        <span class="node" [class.ok]="!!invariants()?.psp" [class.bad]="invariants() && !invariants()!.psp">mock PSP<br><small>mode: {{ invariants()?.psp?.mode ?? '—' }}</small></span>
        <span class="node ok">reconciler<br><small>resolves UNKNOWN</small></span>
        <span class="node" [class.ok]="pipeline()?.outboxBacklog === 0" [class.warn]="(pipeline()?.outboxBacklog ?? 0) > 0">outbox → relay<br><small>backlog {{ pipeline()?.outboxBacklog ?? '—' }}</small></span><span class="arrow">→</span>
        <span class="node ok">Redpanda</span><span class="arrow">→</span>
        <span class="node" [class.ok]="!!consumer()">consumer<br><small>{{ consumer()?.processed ?? '—' }} applied</small></span>
      </div>
    </div>

    <div class="sh-grid" style="margin-top:1rem">
      <div class="sh-card">
        <h3>API (through the load balancer)</h3>
        <dl class="sh-kv">
          <dt>Readiness</dt><dd><span class="badge" [class.ok]="ready()?.status === 'ready'" [class.bad]="ready()?.status !== 'ready'">{{ ready()?.status ?? '…' }}</span></dd>
          <dt>Last answered by</dt><dd>{{ ready()?.servedBy ?? '—' }}</dd>
          <dt>Round trip</dt><dd>{{ ready()?.latencyMs ?? '—' }} ms</dd>
          <dt>Shard map version</dt><dd>{{ ready()?.shardMapVersion ?? '—' }}</dd>
        </dl>
      </div>
      <div class="sh-card">
        <h3>Money invariants</h3>
        <div class="tile"><span class="badge" [class.ok]="invariants()?.ok" [class.bad]="invariants() && !invariants()!.ok">{{ invariants() ? (invariants()!.ok ? 'all hold' : 'VIOLATED') : '…' }}</span></div>
        <dl class="sh-kv" style="margin-top:.5rem">
          <dt>Credited (ledger)</dt><dd>{{ invariants() ? invariants()!.credited.count + ' · ' + fmt(invariants()!.credited.sum) : '—' }}</dd>
          <dt>PSP charged == credited</dt><dd>{{ matchText() }}</dd>
        </dl>
        @for (v of invariants()?.violations ?? []; track v) { <div class="sh-error mono">{{ v }}</div> }
      </div>
      <div class="sh-card">
        <h3>Event pipeline</h3>
        <dl class="sh-kv">
          <dt>Outbox backlog</dt><dd>{{ pipeline()?.outboxBacklog ?? '—' }}</dd>
          <dt>Applied events</dt><dd>{{ consumer()?.processed ?? '—' }}</dd>
          <dt>Duplicates ignored</dt><dd>{{ consumer()?.duplicates ?? '—' }}</dd>
          <dt>Dead-lettered</dt><dd>{{ consumer()?.dead_lettered ?? '—' }}</dd>
        </dl>
        <a routerLink="/scale-hub/events" class="sh-muted">Details →</a>
      </div>
    </div>
  `,
  styles: [SH_STYLES, `
    .flow-row { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; margin-bottom: .75rem; }
    .node-group { display: flex; flex-direction: column; gap: .35rem; }
    .node { border: 2px solid var(--border-strong); border-radius: var(--radius-sm); padding: .35rem .6rem; font-size: .85rem; text-align: center; background: var(--bg-surface); }
    .node small { color: var(--text-muted); font-size: .72rem; }
    .node.ok { border-color: #10b981; }
    .node.warn { border-color: #f59e0b; }
    .node.bad { border-color: #ef4444; }
    .arrow { color: var(--text-muted); }
  `],
})
export class ShOverviewComponent {
  private api = inject(ScaleApiService);
  ready = signal<Ready | null>(null);
  invariants = signal<Invariants | null>(null);
  pipeline = signal<PipelineView | null>(null);
  servedBy = signal<string[]>([]);
  error = signal('');

  consumer = computed(() => this.pipeline()?.consumers[0] ?? null);
  replicas = computed(() => {
    const seen = this.servedBy();
    const names = Array.from(new Set(['api1', 'api2', ...seen.filter(Boolean)]));
    return names.map(name => ({ name, share: seen.length ? Math.round((seen.filter(s => s === name).length / seen.length) * 100) : 0 }));
  });
  matchText = computed(() => {
    const inv = this.invariants();
    if (!inv?.psp) return 'PSP unreachable';
    if (inv.pspMatchesCredited === null) return 'payments in flight…';
    return inv.pspMatchesCredited ? 'yes' : 'NO';
  });

  fmt = (minor: number) => money(minor);
  hasViolation = (nodeId: number) => (this.invariants()?.violations ?? []).some(v => v.startsWith(`node${nodeId}.`));

  constructor() {
    startPolling(async () => {
      const r = await this.api.ready();
      this.ready.set(r);
      this.servedBy.update(list => [...list, r.servedBy ?? ''].slice(-20));
    }, 2000);
    startPolling(async () => {
      try {
        const [inv, pipe] = await Promise.all([this.api.invariants(), this.api.pipeline()]);
        this.invariants.set(inv);
        this.pipeline.set(pipe);
        this.error.set('');
      } catch (err) {
        this.error.set(describeError(err));
      }
    }, 4000);
  }
}
