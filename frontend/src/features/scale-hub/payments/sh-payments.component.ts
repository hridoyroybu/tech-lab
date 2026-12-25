import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  Account, Invariants, LedgerEntry, PSP_MODES, Payment, PaymentResult, PspMode,
  ScaleApiService, describeError, money, newIdempotencyKey,
} from '../services/scale-api.service';
import { startPolling } from '../shared/poller';
import { SH_STYLES } from '../shared/scale-hub.styles';

const MODE_HELP: Record<PspMode, string> = {
  ok: 'Card processor approves every charge.',
  decline: 'Card is declined → FAILED, nothing credited.',
  slow: 'Processor charges but answers after 3 s — longer than our 2 s timeout → UNKNOWN; the reconciler finds the charge → SUCCEEDED.',
  timeout_after_charge: 'Processor charges the card but answers too late → UNKNOWN; the reconciler finds the charge (~10 s) → SUCCEEDED.',
  error_after_charge: 'Processor charges, then returns 503 → UNKNOWN; reconciler finds the charge → SUCCEEDED.',
  error_before_charge: 'Processor fails before charging → UNKNOWN; reconciler sees no charge and re-sends with the SAME key → SUCCEEDED.',
  flaky: 'Random mix of ok and error_after_charge.',
};

/**
 * Payments sandbox: real payments against sharded Postgres, a fault-injecting
 * card processor, the reconciler, and HAProxy in front of 2 API replicas.
 */
@Component({
  selector: 'app-sh-payments',
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
    @if (error()) { <div class="sh-error">{{ error() }}</div> }

    <div class="sh-grid">
      <!-- Accounts -->
      <div class="sh-card">
        <h3>My wallets</h3>
        <p class="sh-muted">An account's id decides its shard: hash(id) → 1 of 64 logical shards → a Postgres node.</p>
        <table class="sh-table">
          <tr><th>Account</th><th>Shard → node</th><th>Balance</th></tr>
          @for (a of accounts(); track a.account_id) {
            <tr class="clickable" [class.selected]="a.account_id === selectedId()" (click)="select(a.account_id)">
              <td class="mono">{{ a.account_id.slice(0, 8) }}…</td>
              <td>{{ a.shard_id }} → pg-shard-{{ a.node_id }}</td>
              <td>{{ fmt(a.balance_minor, a.currency) }}</td>
            </tr>
          } @empty {
            <tr><td colspan="3" class="sh-muted">No wallet yet.</td></tr>
          }
        </table>
        <div class="sh-row" style="margin-top:.75rem">
          <button class="sh-btn" (click)="createAccount()" [disabled]="busy()">+ New wallet (USD)</button>
        </div>
      </div>

      <!-- Pay -->
      <div class="sh-card">
        <h3>Top up with a card</h3>
        @if (!selectedId()) {
          <p class="sh-muted">Pick or create a wallet first.</p>
        } @else {
          <div class="sh-row" style="margin-bottom:.6rem">
            <label>Amount (USD) <input type="number" min="0.01" step="0.01" [(ngModel)]="amount" style="width:7rem"></label>
          </div>
          <div class="sh-row" style="margin-bottom:.4rem">
            <label>Card processor mode
              <select [ngModel]="pspMode()" (ngModelChange)="setMode($event)" [disabled]="busy()">
                @for (m of modes; track m) { <option [value]="m">{{ m }}</option> }
              </select>
            </label>
          </div>
          <p class="sh-muted" style="margin:.2rem 0 .6rem">{{ modeHelp() }}</p>
          <label class="sh-row" style="margin-bottom:.8rem">
            <input type="checkbox" [(ngModel)]="crash"> Crash the API replica right after the processor charged
          </label>
          <div class="sh-row">
            <button class="sh-btn primary" (click)="pay(false)" [disabled]="busy() || !validAmount()">Pay (new key)</button>
            <button class="sh-btn" (click)="pay(true)" [disabled]="busy() || !lastKey()" title="Same Idempotency-Key as the last payment">Send again, same key</button>
          </div>
          @if (last(); as r) {
            <div class="sh-note" style="margin-top:.8rem">
              HTTP <b>{{ r.httpStatus }}</b>
              {{ r.httpStatus === 201 ? '(final now)' : r.httpStatus === 202 ? '(accepted — outcome not known yet)' : '(replay of the same payment)' }}
              · <span class="badge" [class]="r.payment.status">{{ r.payment.status }}</span>
              · answered by <b>{{ r.servedBy ?? '?' }}</b>
              @if (r.replayed) { · <b>Idempotent-Replayed</b>: no new charge }
              <div class="mono sh-muted">key {{ lastKey() }}</div>
            </div>
          }
        }
      </div>

      <!-- Invariants -->
      <div class="sh-card">
        <h3>Is the money right?</h3>
        @if (invariants(); as inv) {
          <span class="badge" [class.ok]="inv.ok" [class.bad]="!inv.ok">{{ inv.ok ? 'All invariants hold' : 'VIOLATION' }}</span>
          <ul class="sh-muted" style="padding-left:1.1rem">
            <li>every ledger transaction balances (debits = credits)</li>
            <li>every balance = sum of its ledger lines</li>
            <li>no payment posted twice; none stuck &gt; 60 s</li>
            <li>card processor charged ({{ inv.psp ? fmt(inv.psp.succeeded_sum) : '—' }}) vs we credited since it started
              ({{ inv.creditedSincePspStart ? fmt(inv.creditedSincePspStart.sum) : '—' }}):
              <b>{{ inv.pspMatchesCredited === null ? 'in flight…' : inv.pspMatchesCredited ? 'match' : 'MISMATCH' }}</b></li>
          </ul>
          @for (v of inv.violations; track v) { <div class="sh-error mono">{{ v }}</div> }
        } @else { <p class="sh-muted">Loading…</p> }
      </div>
    </div>

    @if (selectedId()) {
      <div class="sh-grid" style="margin-top:1rem">
        <div class="sh-card" style="grid-column: span 2">
          <h3>Payments</h3>
          <table class="sh-table">
            <tr><th>Created</th><th>Amount</th><th>Status</th><th>Attempts</th><th>Failure</th></tr>
            @for (p of payments(); track p.payment_id) {
              <tr class="clickable" [class.selected]="p.payment_id === detail()?.payment_id" (click)="openPayment(p.payment_id)">
                <td>{{ p.created_at | date:'HH:mm:ss' }}</td>
                <td>{{ fmt(p.amount_minor, p.currency) }}</td>
                <td><span class="badge" [class]="p.status">{{ p.status }}</span></td>
                <td>{{ p.attempt }}</td>
                <td class="mono">{{ p.failure_code ?? '' }}</td>
              </tr>
            } @empty { <tr><td colspan="5" class="sh-muted">No payments yet.</td></tr> }
          </table>
        </div>

        <div class="sh-card">
          <h3>Payment timeline</h3>
          @if (detail(); as d) {
            <div class="mono sh-muted">PSP key {{ d.psp_key }}</div>
            <ol class="timeline">
              @for (e of d.events ?? []; track $index) {
                <li>
                  <span class="badge" [class]="e.to_status">{{ e.to_status }}</span>
                  <span class="sh-muted">{{ e.created_at | date:'HH:mm:ss.SSS' }}</span>
                  <div>{{ e.reason }}</div>
                </li>
              }
            </ol>
          } @else { <p class="sh-muted">Click a payment.</p> }
        </div>

        <div class="sh-card">
          <h3>Ledger (double entry)</h3>
          <p class="sh-muted">Each success posts D psp_clearing / C this wallet. Rows live in monthly partitions.</p>
          <table class="sh-table">
            <tr><th>Time</th><th>Side</th><th>Amount</th><th>Partition</th></tr>
            @for (l of ledger(); track l.txn_id + l.direction) {
              <tr><td>{{ l.created_at | date:'HH:mm:ss' }}</td><td>{{ l.direction === 'C' ? 'credit' : 'debit' }}</td>
                <td>{{ fmt(l.amount_minor) }}</td><td class="mono">{{ l.partition }}</td></tr>
            } @empty { <tr><td colspan="4" class="sh-muted">Nothing credited yet.</td></tr> }
          </table>
        </div>
      </div>
    }

    <div class="sh-card" style="margin-top:1rem">
      <h3>Things to try</h3>
      <ol class="sh-muted" style="padding-left:1.1rem; margin:0">
        <li>Pay, then <b>Send again, same key</b> → HTTP 200 replay, balance unchanged.</li>
        <li>Mode <b>timeout_after_charge</b> → 202 UNKNOWN, not credited. Watch the timeline: the reconciler resolves it in ~10 s.</li>
        <li>Mode <b>error_before_charge</b> → the reconciler re-sends with the same processor key (attempt 2).</li>
        <li>Tick <b>Crash the API replica</b> → the replica dies after the charge; HAProxy re-sends to the other replica, the key makes it a replay, Docker restarts the dead one.</li>
        <li>Stop Redpanda (<code>docker compose --profile scale stop redpanda</code>) and pay: payments still work, the Event pipeline tab shows the outbox backlog grow, then drain on restart.</li>
      </ol>
    </div>
  `,
  styles: [SH_STYLES, `
    .timeline { list-style: none; padding: 0; margin: .5rem 0 0; }
    .timeline li { border-left: 2px solid var(--border-strong); padding: 0 0 .6rem .7rem; font-size: .85rem; }
  `],
})
export class ShPaymentsComponent {
  private api = inject(ScaleApiService);
  readonly modes = PSP_MODES;

  accounts = signal<Account[]>([]);
  selectedId = signal<string | null>(null);
  payments = signal<Payment[]>([]);
  detail = signal<Payment | null>(null);
  ledger = signal<LedgerEntry[]>([]);
  invariants = signal<Invariants | null>(null);
  pspMode = signal<PspMode>('ok');
  last = signal<PaymentResult | null>(null);
  lastKey = signal<string | null>(null);
  busy = signal(false);
  error = signal('');

  amount = 10;
  crash = false;
  private lastAmount = 0;

  modeHelp = computed(() => MODE_HELP[this.pspMode()] ?? '');
  validAmount = () => Number.isFinite(this.amount) && this.amount > 0 && this.amount <= 1_000_000;
  fmt = (minor: string | number, currency = 'USD') => money(minor, currency);

  private poll = startPolling(() => this.refresh(), 2000);

  constructor() {
    startPolling(async () => this.invariants.set(await this.api.invariants()), 5000);
    void this.api.pspMode().then(m => this.pspMode.set(m.mode)).catch(err => this.error.set(describeError(err)));
  }

  private async refresh() {
    try {
      const accounts = await this.api.myAccounts();
      this.accounts.set(accounts);
      if (!this.selectedId() && accounts[0]) this.selectedId.set(accounts[0].account_id);
      const id = this.selectedId();
      if (id) {
        const [payments, ledger] = await Promise.all([this.api.payments(id), this.api.ledger(id)]);
        this.payments.set(payments);
        this.ledger.set(ledger);
        const d = this.detail();
        if (d) this.detail.set(await this.api.payment(id, d.payment_id));
      }
      this.error.set('');
    } catch (err) {
      this.error.set(describeError(err));
    }
  }

  select(id: string) {
    this.selectedId.set(id);
    this.detail.set(null);
    this.last.set(null);
    this.lastKey.set(null);
    this.poll.now();
  }

  async createAccount() {
    await this.run(async () => {
      const a = await this.api.createAccount('USD');
      this.select(a.account_id);
    });
  }

  async setMode(mode: PspMode) {
    await this.run(async () => this.pspMode.set((await this.api.setPspMode(mode)).mode));
  }

  async pay(sameKey: boolean) {
    const id = this.selectedId();
    if (!id) return;
    const key = sameKey && this.lastKey() ? this.lastKey()! : newIdempotencyKey();
    const amountMinor = sameKey ? this.lastAmount : Math.round(this.amount * 100);
    await this.run(async () => {
      this.lastKey.set(key);
      this.lastAmount = amountMinor;
      const r = await this.api.pay(id, amountMinor, 'USD', key, this.crash && !sameKey);
      this.last.set(r);
      this.detail.set(await this.api.payment(id, r.payment.payment_id));
    });
    this.poll.now();
  }

  async openPayment(paymentId: string) {
    const id = this.selectedId();
    if (id) await this.run(async () => this.detail.set(await this.api.payment(id, paymentId)));
  }

  private async run(fn: () => Promise<void>) {
    this.busy.set(true);
    try {
      await fn();
      this.error.set('');
    } catch (err) {
      this.error.set(describeError(err));
    } finally {
      this.busy.set(false);
    }
  }
}
