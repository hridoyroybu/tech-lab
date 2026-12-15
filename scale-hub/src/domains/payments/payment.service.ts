import crypto from 'crypto';
import { PoolClient } from 'pg';
import { shardRouter } from '../../platform/shard-router';
import { notFound, unprocessable } from '../../lib/errors';
import { uuidv7 } from '../../lib/uuid';
import { logger } from '../../lib/logger';
import { ChargeOutcome, chargePsp } from './psp-client';
import { PaymentStatus, sourcesOf } from './state';

export interface PaymentRow {
  payment_id: string;
  shard_id: number;
  account_id: string;
  amount_minor: string; // bigint comes back as string from pg
  currency: string;
  status: PaymentStatus;
  client_key: string;
  request_hash: string;
  psp_key: string;
  psp_ref: string | null;
  failure_code: string | null;
  attempt: number;
  ledger_posted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export const PSP_CLEARING_ACCOUNT = 'psp_clearing';

export function requestHash(accountId: string, amountMinor: number, currency: string): string {
  return crypto.createHash('sha256').update(JSON.stringify([accountId, amountMinor, currency])).digest('hex');
}

async function addEvent(c: PoolClient, p: PaymentRow, from: PaymentStatus | null, to: PaymentStatus, reason: string) {
  await c.query(
    `INSERT INTO payment_events (event_id, payment_id, shard_id, from_status, to_status, reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [uuidv7(), p.payment_id, p.shard_id, from, to, reason],
  );
  await c.query(
    `INSERT INTO outbox (event_id, aggregate_type, aggregate_id, event_type, payload)
     VALUES ($1, 'payment', $2, $3, $4)`,
    [uuidv7(), p.payment_id, `payment.${to.toLowerCase()}`, JSON.stringify({
      payment_id: p.payment_id, account_id: p.account_id, amount_minor: p.amount_minor,
      currency: p.currency, from_status: from, to_status: to, reason,
    })],
  );
}

export interface TransitionResult { payment: PaymentRow; changed: boolean }

/**
 * Moves a payment to `to` if it is currently in a state that allows it.
 * Row lock + status guard = exactly one winner when the API, the reconciler
 * (and later a webhook) race to finalise the same payment. Only the winner
 * posts the ledger, so a payment is credited exactly once.
 */
export async function transition(
  accountId: string, paymentId: string, to: PaymentStatus,
  opts: { reason: string; pspRef?: string; failureCode?: string },
): Promise<TransitionResult> {
  return shardRouter.tx(accountId, async c => {
    const cur = await c.query<PaymentRow>(
      'SELECT * FROM payments WHERE payment_id = $1 AND account_id = $2 FOR UPDATE', [paymentId, accountId],
    );
    const before = cur.rows[0];
    if (!before) throw notFound('Payment');
    if (!sourcesOf(to).includes(before.status)) return { payment: before, changed: false };

    const upd = await c.query<PaymentRow>(
      `UPDATE payments
          SET status = $2, psp_ref = COALESCE($3, psp_ref), failure_code = $4,
              ledger_posted_at = CASE WHEN $2 = 'SUCCEEDED' THEN now() ELSE ledger_posted_at END,
              updated_at = now()
        WHERE payment_id = $1
        RETURNING *`,
      [paymentId, to, opts.pspRef ?? null, opts.failureCode ?? null],
    );
    const after = upd.rows[0]!;

    if (to === 'SUCCEEDED') {
      // Double entry: money arrives from the PSP clearing account into the wallet.
      const amount = after.amount_minor;
      await c.query(
        `INSERT INTO ledger_entries (entry_id, txn_id, shard_id, ledger_account, direction, amount_minor)
         VALUES ($1, $3, $4, $5, 'D', $6), ($2, $3, $4, $7, 'C', $6)`,
        [uuidv7(), uuidv7(), after.payment_id, after.shard_id, PSP_CLEARING_ACCOUNT, amount, `acct:${after.account_id}`],
      );
      await c.query(
        `UPDATE accounts SET balance_minor = balance_minor + $2, version = version + 1, updated_at = now()
          WHERE account_id = $1`,
        [after.account_id, amount],
      );
    }
    await addEvent(c, after, before.status, to, opts.reason);
    return { payment: after, changed: true };
  });
}

export function applyOutcome(p: Pick<PaymentRow, 'account_id' | 'payment_id'>, outcome: ChargeOutcome, source: string) {
  switch (outcome.kind) {
    case 'succeeded':
      return transition(p.account_id, p.payment_id, 'SUCCEEDED', { reason: `${source}: psp succeeded`, pspRef: outcome.pspRef });
    case 'declined':
      return transition(p.account_id, p.payment_id, 'FAILED', { reason: `${source}: psp declined`, failureCode: outcome.code });
    case 'unknown':
      return transition(p.account_id, p.payment_id, 'UNKNOWN', { reason: `${source}: ${outcome.reason}`, failureCode: outcome.reason });
  }
}

export interface CreatePaymentInput {
  accountId: string;
  amountMinor: number;
  currency: string;
  clientKey: string;
  /** Chaos hook: exit the process right after the PSP charged, before recording it. */
  crashAfterPsp?: boolean;
  /**
   * Called only when this request would create a NEW payment, before anything
   * is written. Return null to admit (with a release callback), or throw to
   * refuse (e.g. circuit open → 503, nothing recorded).
   */
  admitNew?: () => (result: 'ok' | 'failure') => void;
}

export interface CreatePaymentResult { payment: PaymentRow; replayed: boolean }

export async function createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
  const hash = requestHash(input.accountId, input.amountMinor, input.currency);

  // 1. Record intent first (status PROCESSING) with a fixed PSP key. If we
  //    crash after this, the reconciler finds the row and finishes the job.
  type Release = (result: 'ok' | 'failure') => void;
  let release: Release | null = null;
  const done = (r: 'ok' | 'failure') => { const fn = release as Release | null; release = null; fn?.(r); };
  const created = await shardRouter.tx(input.accountId, async (c, target) => {
    const acct = await c.query<{ currency: string }>('SELECT currency FROM accounts WHERE account_id = $1', [input.accountId]);
    if (!acct.rows[0]) throw notFound('Account');
    if (acct.rows[0].currency !== input.currency) {
      throw unprocessable('CURRENCY_MISMATCH', `Account currency is ${acct.rows[0].currency}`);
    }
    // Replays never need the PSP, so look for the key before asking the guard.
    const prior = await c.query<PaymentRow>(
      'SELECT * FROM payments WHERE account_id = $1 AND client_key = $2', [input.accountId, input.clientKey]);
    if (!prior.rows[0] && input.admitNew && !release) release = input.admitNew();
    const ins = await c.query<PaymentRow>(
      `INSERT INTO payments (payment_id, shard_id, account_id, amount_minor, currency, status, client_key, request_hash, psp_key)
       VALUES ($1, $2, $3, $4, $5, 'PROCESSING', $6, $7, $8)
       ON CONFLICT (account_id, client_key) DO NOTHING
       RETURNING *`,
      [uuidv7(), target.logicalShard, input.accountId, input.amountMinor, input.currency, input.clientKey, hash, uuidv7()],
    );
    if (ins.rows[0]) {
      await addEvent(c, ins.rows[0], null, 'PROCESSING', 'created');
      return { row: ins.rows[0], isNew: true };
    }
    // Same Idempotency-Key seen before: replay, unless the body differs.
    const existing = await c.query<PaymentRow>(
      'SELECT * FROM payments WHERE account_id = $1 AND client_key = $2', [input.accountId, input.clientKey],
    );
    const row = existing.rows[0]!;
    if (row.request_hash !== hash) {
      throw unprocessable('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used with a different request');
    }
    return { row, isNew: false };
  }).catch(err => { done('ok'); throw err; }); // nothing was sent to the PSP

  if (!created.isNew) {
    done('ok'); // lost an insert race to a concurrent request: nothing was sent
    return { payment: created.row, replayed: true };
  }

  // 2. Call the PSP outside any DB transaction (never hold locks across network I/O).
  const p = created.row;
  const outcome = await chargePsp(p.psp_key, Number(p.amount_minor), p.currency); // never throws
  done(outcome.kind === 'unknown' ? 'failure' : 'ok');

  if (input.crashAfterPsp && outcome.kind === 'succeeded') {
    logger.error('CHAOS: crashing after PSP charged, before recording the result', { paymentId: p.payment_id });
    process.exit(1);
  }

  // 3. Record the outcome. UNKNOWN is left for the reconciler.
  const result = await applyOutcome(p, outcome, 'api');
  return { payment: result.payment, replayed: false };
}

export async function getPayment(accountId: string, paymentId: string) {
  const rows = await shardRouter.query<PaymentRow>(accountId,
    'SELECT * FROM payments WHERE payment_id = $1 AND account_id = $2', [paymentId, accountId]);
  if (!rows[0]) throw notFound('Payment');
  const events = await shardRouter.query(accountId,
    `SELECT from_status, to_status, reason, created_at FROM payment_events
      WHERE payment_id = $1 ORDER BY created_at, event_id`, [paymentId]);
  return { ...rows[0], events };
}

export async function listPayments(accountId: string, limit: number) {
  return shardRouter.query<PaymentRow>(accountId,
    'SELECT * FROM payments WHERE account_id = $1 ORDER BY created_at DESC LIMIT $2', [accountId, limit]);
}
