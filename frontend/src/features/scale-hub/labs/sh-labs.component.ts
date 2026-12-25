import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Account, CacheView, Consistency, NetworkFault, NetworkLink, ProtectMode, ReplicaStatus, ScaleApiService, ShardMove,
  StoredFile, describeError, money,
} from '../services/scale-api.service';
import { startPolling } from '../shared/poller';
import { SH_STYLES } from '../shared/scale-hub.styles';

const RESUME_KEY = 'scale-hub.pending-upload';

/**
 * Hands-on labs, each backed by real infrastructure:
 *   live shard move · read replica + read-your-writes · cache stampede ·
 *   network faults (toxiproxy) · resumable uploads + CDN share links.
 */
@Component({
  selector: 'app-sh-labs',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (error()) { <div class="sh-error">{{ error() }}</div> }
    <div class="sh-row" style="margin-bottom:1rem">
      <span class="sh-muted">Account used by the labs:</span>
      <select [(ngModel)]="accountId" (ngModelChange)="onAccount()">
        @for (a of accounts(); track a.account_id) {
          <option [value]="a.account_id">{{ a.account_id.slice(0, 8) }} — node {{ a.node_id }}, shard {{ a.shard_id }}, {{ money(a.balance_minor, a.currency) }}</option>
        }
      </select>
      <button class="sh-btn" (click)="newAccount()">New account</button>
    </div>

    <div class="sh-grid">
      <!-- 1. Live shard move -->
      <div class="sh-card">
        <h3>1 · Move a shard between nodes, live</h3>
        <p class="sh-muted">Copies the shard's rows to the other node while it keeps serving, freezes writes for a moment
          (503 + Retry-After), copies the last changes, verifies totals, switches the map and deletes the old copy.</p>
        @if (current(); as a) {
          <div class="sh-row">
            <button class="sh-btn primary" (click)="move(a.shard_id, 1 - a.node_id)" [disabled]="busy()">
              Move shard {{ a.shard_id }}: node {{ a.node_id }} → {{ 1 - a.node_id }}</button>
          </div>
        }
        <table class="sh-table" style="margin-top:.5rem">
          <tr><th>#</th><th>Shard</th><th>Nodes</th><th>Status</th><th>Writes frozen</th></tr>
          @for (m of moves(); track m.id) {
            <tr><td>{{ m.id }}</td><td>{{ m.logical_shard }}</td><td>{{ m.from_node }} → {{ m.to_node }}</td>
              <td><span class="badge" [class.ok]="m.status === 'DONE'" [class.bad]="m.status === 'FAILED'" [class.info]="m.status !== 'DONE' && m.status !== 'FAILED'">{{ m.status }}</span>
                @if (m.error) { <span class="sh-muted">{{ m.error }}</span> }</td>
              <td>{{ m.frozen_ms !== null ? m.frozen_ms + ' ms' : '—' }}</td></tr>
          }
        </table>
      </div>

      <!-- 2. Read replica -->
      <div class="sh-card">
        <h3>2 · Read replica &amp; read-your-writes</h3>
        <p class="sh-muted">Node 0 has a streaming replica. Add lag, write, then read three ways. Reads only use the replica
          for accounts on node 0.</p>
        @for (r of replicas(); track r.nodeId) {
          @if (r.configured) {
            <dl class="sh-kv">
              <dt>Node {{ r.nodeId }} stream</dt><dd>{{ r.primary?.stream?.state ?? r.primary?.error ?? 'down' }}</dd>
              <dt>Lag</dt><dd>{{ r.primary?.stream?.lag_bytes ?? '—' }} bytes</dd>
              <dt>Apply delay</dt><dd>{{ r.replica?.apply_delay ?? r.replica?.error }}</dd>
            </dl>
          }
        }
        <div class="sh-row">
          <button class="sh-btn" (click)="delay(0)">No lag</button>
          <button class="sh-btn" (click)="delay(3000)">Lag 3 s</button>
          <button class="sh-btn" (click)="delay(10000)">Lag 10 s</button>
        </div>
        <div class="sh-row" style="margin-top:.5rem">
          <button class="sh-btn primary" (click)="writeThenRead()" [disabled]="busy() || !accountId">Top up 1.00, then read</button>
        </div>
        @if (lsn()) { <p class="sh-muted mono">X-Commit-LSN {{ lsn() }}</p> }
        <table class="sh-table">
          @for (r of reads(); track r.mode) {
            <tr><td>{{ r.mode }}</td><td><span class="badge" [class.info]="r.from === 'replica'">{{ r.from }}</span></td>
              <td>{{ r.balance }}</td><td class="sh-muted">{{ r.reason }}</td></tr>
          }
        </table>
      </div>

      <!-- 3. Cache -->
      <div class="sh-card">
        <h3>3 · Cache-aside &amp; stampede protection</h3>
        <p class="sh-muted">The account summary is deliberately slow ({{ cache()?.settings?.loadCostMs }} ms). Expire it and fire
          50 reads at once: count how many reach the database.</p>
        @if (cache(); as c) {
          <dl class="sh-kv">
            <dt>Redis</dt><dd>{{ c.up ? 'up' : 'down' }} · {{ c.keys ?? 0 }} keys · {{ c.memory?.used }} / {{ c.memory?.max }} ({{ c.memory?.policy }})</dd>
            <dt>Hits / misses</dt><dd>{{ c.stats?.hits }} / {{ c.stats?.misses }} ({{ c.stats?.hit_ratio ?? '—' }}%)</dd>
            <dt>DB loads</dt><dd><b>{{ c.stats?.db_loads }}</b> · lock waits {{ c.stats?.lock_waits }} · invalidations {{ c.stats?.invalidations }}</dd>
          </dl>
          <div class="sh-row">
            <span class="sh-muted">Protection:</span>
            @for (p of protectModes; track p) {
              <button class="sh-btn" [class.primary]="c.settings.protect === p" (click)="protect(p)">{{ p }}</button>
            }
          </div>
        }
        <div class="sh-row" style="margin-top:.5rem">
          <button class="sh-btn" (click)="readSummary()" [disabled]="!accountId">Read summary</button>
          <button class="sh-btn primary" (click)="stampede()" [disabled]="busy() || !accountId">Stampede ×50</button>
          @if (summaryNote()) { <span class="sh-muted">{{ summaryNote() }}</span> }
        </div>
      </div>

      <!-- 4. Network faults -->
      <div class="sh-card">
        <h3>4 · Network faults (CAP in practice)</h3>
        <p class="sh-muted">scale-hub reaches the shard primaries and the card processor through toxiproxy. Partition node 0,
          then try a payment (refused fast), a strong read (refused) and an eventual read (served by the replica).</p>
        <table class="sh-table">
          @for (l of links(); track l.name) {
            <tr><td><b>{{ l.name }}</b> <span class="sh-muted">{{ l.upstream }}</span></td>
              <td><span class="badge" [class.ok]="l.state === 'healthy'" [class.bad]="l.state !== 'healthy'">{{ l.state }}</span></td>
              <td class="sh-row">
                <button class="sh-btn" (click)="fault(l.name, 'partition')">Partition</button>
                <button class="sh-btn" (click)="fault(l.name, 'blackhole')">Blackhole</button>
                <button class="sh-btn" (click)="fault(l.name, 'latency', 2500)">+2.5 s</button>
                <button class="sh-btn" (click)="fault(l.name, 'heal')">Heal</button>
              </td></tr>
          }
        </table>
        <div class="sh-row" style="margin-top:.5rem">
          <button class="sh-btn" (click)="probe('pay')" [disabled]="!accountId">Try payment</button>
          <button class="sh-btn" (click)="probe('strong')" [disabled]="!accountId">Strong read</button>
          <button class="sh-btn" (click)="probe('eventual')" [disabled]="!accountId">Eventual read</button>
        </div>
        @if (probeNote()) { <p class="sh-muted mono">{{ probeNote() }}</p> }
      </div>

      <!-- 5. Files -->
      <div class="sh-card">
        <h3>5 · Resumable uploads &amp; CDN share links</h3>
        <p class="sh-muted">Needs <code>--profile files</code>. 5 MiB parts go straight from the browser to the object store
          (presigned URLs). Close the tab mid-upload, pick the same file again: only missing parts are sent.</p>
        <div class="sh-row">
          <input type="file" (change)="pick($event)" />
          @if (progress()) { <span class="sh-muted">{{ progress() }}</span> }
        </div>
        @if (pendingName()) { <p class="sh-note">Unfinished upload: {{ pendingName() }} — choose the same file to resume.</p> }
        <table class="sh-table" style="margin-top:.5rem">
          @for (f of files(); track f.file_id) {
            <tr><td>{{ f.name }}</td><td>{{ (f.size_bytes / 1048576).toFixed(1) }} MiB</td>
              <td><span class="badge" [class.ok]="f.status === 'READY'">{{ f.status }}</span></td>
              <td class="sh-row">
                @if (f.status === 'READY') {
                  <button class="sh-btn" (click)="share(f, 60)">Share 60 s</button>
                  <button class="sh-btn" (click)="revoke(f)">Revoke</button>
                }
                <button class="sh-btn" (click)="remove(f)">Delete</button>
              </td></tr>
          }
        </table>
        @if (shareUrl()) {
          <p class="sh-muted">Link (open it twice and check the <code>X-Cache-Status</code> header):
            <a [href]="shareUrl()" target="_blank" rel="noopener" class="mono">{{ shareUrl() }}</a></p>
        }
      </div>
    </div>
  `,
  styles: [SH_STYLES, `select { max-width: 100%; } input[type=file] { max-width: 100%; }`],
})
export class ShLabsComponent implements OnInit {
  private api = inject(ScaleApiService);
  money = money;
  protectModes: ProtectMode[] = ['none', 'singleflight', 'lock'];

  error = signal('');
  busy = signal(false);
  accounts = signal<Account[]>([]);
  accountId = '';
  current = signal<Account | null>(null);
  moves = signal<ShardMove[]>([]);
  replicas = signal<ReplicaStatus[]>([]);
  lsn = signal('');
  reads = signal<{ mode: string; from: string; balance: string; reason: string }[]>([]);
  cache = signal<CacheView | null>(null);
  summaryNote = signal('');
  links = signal<NetworkLink[]>([]);
  probeNote = signal('');
  files = signal<StoredFile[]>([]);
  progress = signal('');
  pendingName = signal('');
  shareUrl = signal('');

  constructor() {
    startPolling(() => this.refresh(), 2000);
  }

  async ngOnInit() {
    await this.loadAccounts();
    const pending = localStorage.getItem(RESUME_KEY);
    if (pending) this.pendingName.set((JSON.parse(pending) as { name: string }).name);
  }

  private async run(fn: () => Promise<unknown>) {
    this.error.set('');
    try { await fn(); } catch (err) { this.error.set(describeError(err)); }
  }

  private async refresh() {
    const [moves, replicas, cache, links, files] = await Promise.allSettled([
      this.api.shardMoves(), this.api.replicas(), this.api.cache(), this.api.networkLinks(), this.api.files(),
    ]);
    if (moves.status === 'fulfilled') this.moves.set(moves.value);
    if (replicas.status === 'fulfilled') this.replicas.set(replicas.value);
    if (cache.status === 'fulfilled') this.cache.set(cache.value);
    if (links.status === 'fulfilled') this.links.set(links.value);
    if (files.status === 'fulfilled') this.files.set(files.value);
    if (this.accountId) {
      // Strong read keeps the account card honest (node changes after a move).
      const a = await this.api.readWithConsistency(this.accountId, 'strong').catch(() => null);
      if (a) this.current.set({ ...a.account });
    }
  }

  private async loadAccounts() {
    await this.run(async () => {
      const list = await this.api.myAccounts();
      this.accounts.set(list);
      if (!this.accountId && list[0]) { this.accountId = list[0].account_id; this.onAccount(); }
    });
  }

  onAccount() { this.current.set(this.accounts().find(a => a.account_id === this.accountId) ?? null); this.reads.set([]); }

  newAccount() {
    this.run(async () => {
      const a = await this.api.createAccount('USD');
      this.accountId = a.account_id;
      await this.loadAccounts();
      this.onAccount();
    });
  }

  move(shard: number, toNode: number) {
    this.run(async () => { await this.api.moveShard(shard, toNode); this.moves.set(await this.api.shardMoves()); });
  }

  delay(ms: number) { this.run(async () => { await this.api.setReplicaDelay(0, ms); this.replicas.set(await this.api.replicas()); }); }

  writeThenRead() {
    this.busy.set(true);
    this.run(async () => {
      const { lsn, payment } = await this.api.writeForLsn(this.accountId, 100);
      this.lsn.set(lsn);
      const modes: [string, Consistency, string?][] = [['strong', 'strong'], ['eventual', 'eventual'], ['read-your-writes', 'ryw', lsn]];
      const out = [];
      for (const [label, c, l] of modes) {
        const r = await this.api.readWithConsistency(this.accountId, c, l);
        out.push({ mode: label, from: r.from, balance: money(r.account.balance_minor, r.account.currency), reason: r.reason });
      }
      this.reads.set(out);
      if (payment.status !== 'SUCCEEDED') this.error.set(`Payment is ${payment.status} — balance changes once it settles`);
    }).finally(() => this.busy.set(false));
  }

  protect(p: ProtectMode) { this.run(async () => this.cache.set(await this.api.cacheSettings({ protect: p }))); }

  readSummary() {
    this.run(async () => {
      const t = performance.now();
      const r = await this.api.summary(this.accountId);
      this.summaryNote.set(`${r.cache} in ${Math.round(performance.now() - t)} ms`);
    });
  }

  stampede() {
    this.busy.set(true);
    this.run(async () => {
      await this.api.cacheDrop(this.accountId);
      await this.api.cacheResetStats();
      const t = performance.now();
      const results = await Promise.all(Array.from({ length: 50 }, () => this.api.summary(this.accountId)));
      const c = await this.api.cache();
      this.cache.set(c);
      const counts = results.reduce<Record<string, number>>((m, r) => ({ ...m, [r.cache]: (m[r.cache] ?? 0) + 1 }), {});
      this.summaryNote.set(`50 reads in ${Math.round(performance.now() - t)} ms → ${c.stats?.db_loads} DB loads ${JSON.stringify(counts)}`);
    }).finally(() => this.busy.set(false));
  }

  fault(link: string, f: NetworkFault, latencyMs?: number) {
    this.run(async () => this.links.set(await this.api.networkFault(link, f, latencyMs)));
  }

  probe(kind: 'pay' | 'strong' | 'eventual') {
    const t = performance.now();
    const ms = () => `${Math.round(performance.now() - t)} ms`;
    this.probeNote.set('…');
    (async () => {
      try {
        if (kind === 'pay') {
          const { payment } = await this.api.writeForLsn(this.accountId, 100);
          this.probeNote.set(`payment → ${payment.status} (${ms()})`);
        } else {
          const r = await this.api.readWithConsistency(this.accountId, kind);
          this.probeNote.set(`${kind} read → ${r.from}, ${money(r.account.balance_minor, r.account.currency)} (${ms()})`);
        }
      } catch (err) {
        this.probeNote.set(`${kind} → ${describeError(err)} (${ms()})`);
      }
    })();
  }

  /** Upload (or resume) a file: ask which parts are missing, PUT them, complete. */
  pick(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.run(async () => {
      const pending = JSON.parse(localStorage.getItem(RESUME_KEY) ?? 'null') as { fileId: string; name: string; size: number } | null;
      let fileId: string;
      if (pending && pending.name === file.name && pending.size === file.size) {
        fileId = pending.fileId;
      } else {
        fileId = (await this.api.startUpload(file.name, file.size, file.type)).file_id;
        localStorage.setItem(RESUME_KEY, JSON.stringify({ fileId, name: file.name, size: file.size }));
      }
      const plan = await this.api.uploadPlan(fileId);
      let done = plan.uploaded.length;
      this.progress.set(`${done}/${plan.parts_total} parts${done ? ' (resumed)' : ''}`);
      for (const part of plan.missing) {
        await this.api.putPart(part.url, file.slice(part.start, part.end));
        done++;
        this.progress.set(`${done}/${plan.parts_total} parts`);
      }
      await this.api.completeUpload(fileId);
      localStorage.removeItem(RESUME_KEY);
      this.pendingName.set('');
      this.progress.set('done');
      this.files.set(await this.api.files());
    });
  }

  share(f: StoredFile, ttl: number) { this.run(async () => this.shareUrl.set((await this.api.shareFile(f.file_id, ttl)).cdn_url)); }
  revoke(f: StoredFile) { this.run(async () => { const r = await this.api.revokeShares(f.file_id); this.error.set(r.note); }); }
  remove(f: StoredFile) { this.run(async () => { await this.api.deleteFile(f.file_id); this.files.set(await this.api.files()); }); }
}
