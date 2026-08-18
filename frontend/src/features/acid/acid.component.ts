import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface Accounts { alice: number; bob: number; }

interface TransferStep {
  step: 'debit' | 'credit' | 'rollback' | 'commit';
  account?: string;
  delta?: number;
  balance?: number;
  note?: string;
}

interface TransferResult {
  success: boolean;
  crashed?: boolean;
  error?: string;
  steps: TransferStep[];
  accounts: Accounts;
}

type RunState = 'idle' | 'running' | 'done';

@Component({
  selector: 'app-acid',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './acid.component.html',
  styleUrl: './acid.component.scss',
})
export class AcidComponent implements OnInit {
  private readonly base = `${environment.apiBaseUrl}/api/acid`;

  accounts: Accounts = { alice: 1000, bob: 500 };
  transferAmount = 200;
  simulateFailure = false;

  naiveState: RunState = 'idle';
  atomicState: RunState = 'idle';

  naiveResult: TransferResult | null = null;
  atomicResult: TransferResult | null = null;

  // ── Code snippets ────────────────────────────────────────────
  readonly naiveSql = `-- No transaction wrapper
UPDATE accounts SET balance = balance - 200 WHERE name = 'alice';
-- 💥 Server crashes here
UPDATE accounts SET balance = balance + 200 WHERE name = 'bob';
-- Never executes — Alice lost £200, Bob gained nothing`.trim();

  readonly atomicSql = `-- Wrapped in a transaction
BEGIN;
  UPDATE accounts SET balance = balance - 200 WHERE name = 'alice';
  -- 💥 Server crashes here
  UPDATE accounts SET balance = balance + 200 WHERE name = 'bob';
ROLLBACK;  -- Engine detects failure, undoes the debit
-- Both accounts unchanged`.trim();

  readonly ormTxCode = `// Sequelize
await sequelize.transaction(async (t) => {
  await Account.decrement('balance', { by: 200, where: { name: 'alice' }, transaction: t });
  await Account.increment('balance', { by: 200, where: { name: 'bob'  }, transaction: t });
  // auto-commits on success, auto-rollbacks on throw
});

// Prisma
await prisma.$transaction([
  prisma.account.update({ where: { name: 'alice' }, data: { balance: { decrement: 200 } } }),
  prisma.account.update({ where: { name: 'bob'   }, data: { balance: { increment: 200 } } }),
]);`.trim();

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.loadAccounts();
  }

  loadAccounts(): void {
    this.http.get<{ accounts: Accounts }>(`${this.base}/accounts`).subscribe({
      next: ({ accounts }) => { this.accounts = accounts; },
    });
  }

  /** Runs an unwrapped two-step transfer; with simulateFailure ON the second UPDATE never runs → inconsistent state. */
  runNaive(): void {
    this.naiveState = 'running';
    this.naiveResult = null;
    this.http.post<TransferResult>(`${this.base}/transfer-naive`, {
      from: 'alice', to: 'bob',
      amount: this.transferAmount,
      simulateFailure: this.simulateFailure,
    }).subscribe({
      next: (result) => {
        this.naiveResult = result;
        this.accounts = result.accounts;
        this.naiveState = 'done';
      },
      error: () => { this.naiveState = 'idle'; },
    });
  }

  /** Same transfer wrapped in BEGIN/COMMIT — server rollback restores both balances on simulated failure. */
  runAtomic(): void {
    this.atomicState = 'running';
    this.atomicResult = null;
    this.http.post<TransferResult>(`${this.base}/transfer-atomic`, {
      from: 'alice', to: 'bob',
      amount: this.transferAmount,
      simulateFailure: this.simulateFailure,
    }).subscribe({
      next: (result) => {
        this.atomicResult = result;
        this.accounts = result.accounts;
        this.atomicState = 'done';
      },
      error: () => { this.atomicState = 'idle'; },
    });
  }

  reset(): void {
    this.http.post<{ accounts: Accounts }>(`${this.base}/reset`, {}).subscribe({
      next: ({ accounts }) => {
        this.accounts = accounts;
        this.naiveState = 'idle';
        this.atomicState = 'idle';
        this.naiveResult = null;
        this.atomicResult = null;
      },
    });
  }

  stepIcon(step: TransferStep['step']): string {
    const map: Record<string, string> = {
      debit: '➖', credit: '➕', rollback: '↩️', commit: '✅',
    };
    return map[step] ?? '•';
  }

  stepLabel(s: TransferStep): string {
    if (s.step === 'debit' || s.step === 'credit') {
      const sign = (s.delta ?? 0) > 0 ? '+' : '';
      return `${s.step.toUpperCase()} ${s.account}: ${sign}$${Math.abs(s.delta ?? 0)} → $${s.balance}`;
    }
    return s.note ?? s.step.toUpperCase();
  }
}
