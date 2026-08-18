import { Router, Request, Response } from 'express';

const router = Router();

// ── In-memory "database" ─────────────────────────────────────
// Shared mutable state — intentional, so failed naive transfers
// leave a permanently inconsistent balance until the user resets.

interface Accounts {
  alice: number;
  bob: number;
}

const INITIAL: Accounts = { alice: 1000, bob: 500 };
let accounts: Accounts = { ...INITIAL };

interface TransferStep {
  step: 'debit' | 'credit' | 'rollback' | 'commit';
  account?: string;
  delta?: number;
  balance?: number;
  note?: string;
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const STEP_DELAY = 300; // ms — makes each step visible in the UI

// ── GET /accounts ────────────────────────────────────────────
router.get('/accounts', (_req: Request, res: Response) => {
  res.json({ accounts: { ...accounts } });
});

// ── POST /reset ───────────────────────────────────────────────
router.post('/reset', (_req: Request, res: Response) => {
  accounts = { ...INITIAL };
  res.json({ accounts: { ...accounts } });
});

// ── POST /transfer-naive ──────────────────────────────────────
// No transaction guard — operations mutate state immediately.
// A simulated crash after the debit leaves accounts inconsistent.
router.post('/transfer-naive', async (req: Request, res: Response) => {
  const { from, to, amount, simulateFailure } = req.body as {
    from: keyof Accounts;
    to: keyof Accounts;
    amount: number;
    simulateFailure: boolean;
  };

  const steps: TransferStep[] = [];

  // Step 1 — Debit (mutation happens immediately)
  await sleep(STEP_DELAY);
  accounts[from] -= amount;
  steps.push({ step: 'debit', account: from, delta: -amount, balance: accounts[from] });

  // Simulated crash — the credit never runs, money is gone
  if (simulateFailure) {
    res.status(200).json({
      success: false,
      crashed: true,
      error: 'Server process crashed after debit — credit never executed.',
      steps,
      accounts: { ...accounts },
    });
    return;
  }

  // Step 2 — Credit
  await sleep(STEP_DELAY);
  accounts[to] += amount;
  steps.push({ step: 'credit', account: to, delta: +amount, balance: accounts[to] });

  steps.push({ step: 'commit', note: 'Changes persisted (no rollback possible)' });

  res.json({ success: true, steps, accounts: { ...accounts } });
});

// ── POST /transfer-atomic ─────────────────────────────────────
// Wraps both operations in a try/catch with a snapshot acting as
// the rollback log — identical to BEGIN / ROLLBACK in SQL.
router.post('/transfer-atomic', async (req: Request, res: Response) => {
  const { from, to, amount, simulateFailure } = req.body as {
    from: keyof Accounts;
    to: keyof Accounts;
    amount: number;
    simulateFailure: boolean;
  };

  // BEGIN TRANSACTION — capture snapshot (the "undo log")
  const snapshot: Accounts = { ...accounts };
  const steps: TransferStep[] = [];

  try {
    // Step 1 — Debit (inside transaction)
    await sleep(STEP_DELAY);
    accounts[from] -= amount;
    steps.push({ step: 'debit', account: from, delta: -amount, balance: accounts[from] });

    // Simulated crash — triggers the catch block → ROLLBACK
    if (simulateFailure) {
      throw new Error('Server process crashed after debit.');
    }

    // Step 2 — Credit (inside transaction)
    await sleep(STEP_DELAY);
    accounts[to] += amount;
    steps.push({ step: 'credit', account: to, delta: +amount, balance: accounts[to] });

    // COMMIT
    steps.push({ step: 'commit', note: 'All steps succeeded — changes committed.' });
    res.json({ success: true, steps, accounts: { ...accounts } });

  } catch (err) {
    // ROLLBACK — restore snapshot, nothing persisted
    await sleep(STEP_DELAY);
    accounts = { ...snapshot };
    steps.push({
      step: 'rollback',
      note: 'Error caught — all changes reverted to pre-transaction state.',
    });

    res.json({
      success: false,
      crashed: true,
      error: (err as Error).message,
      steps,
      accounts: { ...accounts },
    });
  }
});

export { router as acidRouter };
