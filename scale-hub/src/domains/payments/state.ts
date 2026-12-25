/**
 * Payment state machine (slice 1: one-step "charge" = authorize + capture).
 *
 *   PROCESSING ──psp succeeded──▶ SUCCEEDED   (ledger posted, balance credited)
 *       │ └────psp declined───▶ FAILED
 *       └─timeout/5xx/crash─▶ UNKNOWN ──reconciler asks the PSP──▶ SUCCEEDED | FAILED
 *
 * UNKNOWN is the honest state when we sent the charge but never learned the
 * result: the card may or may not have been charged. It must never be
 * treated as failed (the customer would be charged without credit) nor
 * retried with a new PSP key (the customer could be charged twice).
 */
export const PAYMENT_STATUSES = ['PROCESSING', 'SUCCEEDED', 'FAILED', 'UNKNOWN'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

const ALLOWED: Record<PaymentStatus, readonly PaymentStatus[]> = {
  PROCESSING: ['SUCCEEDED', 'FAILED', 'UNKNOWN'],
  UNKNOWN: ['SUCCEEDED', 'FAILED'],
  SUCCEEDED: [],
  FAILED: [],
};

export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return ALLOWED[from].includes(to);
}

/** States a transition to `to` may start from (used in guarded UPDATEs). */
export function sourcesOf(to: PaymentStatus): PaymentStatus[] {
  return PAYMENT_STATUSES.filter(s => canTransition(s, to));
}

export function isTerminal(status: PaymentStatus): boolean {
  return ALLOWED[status].length === 0;
}
