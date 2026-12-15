/**
 * Bulkhead + circuit breaker for calls to the card processor (PSP), one per
 * API replica (slice 5).
 *
 * Bulkhead: at most `maxInflight` PSP calls at once. A slow PSP then can't
 *   tie up every request handler and DB connection of the replica.
 * Breaker:  after `failureThreshold` consecutive unknown outcomes (timeout,
 *   5xx, unreachable) it OPENS: new payments are refused immediately (503,
 *   nothing recorded, client retries later with the same key) instead of
 *   each waiting 2 s for a timeout. After `cooldownMs` it lets ONE trial
 *   payment through (HALF_OPEN): success closes it, failure re-opens it.
 *
 * Only *new* payments are gated; replays of an existing Idempotency-Key are
 * answered from the database and never touch the PSP.
 */
export type BreakerState = 'closed' | 'open' | 'half_open';
export type PspResult = 'ok' | 'failure';
export type Admission =
  | { ok: true; release: (result: PspResult) => void }
  | { ok: false; reason: 'CIRCUIT_OPEN' | 'PSP_BUSY'; retryAfterS: number };

export interface PspGuardOptions {
  maxInflight: number;
  failureThreshold: number;
  cooldownMs: number;
  now?: () => number;
}

export class PspGuard {
  private state: BreakerState = 'closed';
  private inflight = 0;
  private consecutiveFailures = 0;
  private openedAt = 0;
  private trialInFlight = false;
  private readonly now: () => number;
  readonly stats = { admitted: 0, rejectedOpen: 0, rejectedBusy: 0, timesOpened: 0, failures: 0 };

  constructor(private readonly opts: PspGuardOptions) {
    this.now = opts.now ?? Date.now;
  }

  tryAcquire(): Admission {
    if (this.state === 'open') {
      const waited = this.now() - this.openedAt;
      if (waited < this.opts.cooldownMs) {
        this.stats.rejectedOpen++;
        return { ok: false, reason: 'CIRCUIT_OPEN', retryAfterS: Math.max(1, Math.ceil((this.opts.cooldownMs - waited) / 1000)) };
      }
      this.state = 'half_open';
    }
    if (this.state === 'half_open') {
      if (this.trialInFlight) {
        this.stats.rejectedOpen++;
        return { ok: false, reason: 'CIRCUIT_OPEN', retryAfterS: 1 };
      }
      this.trialInFlight = true;
      return this.admit(true);
    }
    if (this.inflight >= this.opts.maxInflight) {
      this.stats.rejectedBusy++;
      return { ok: false, reason: 'PSP_BUSY', retryAfterS: 1 };
    }
    return this.admit(false);
  }

  private admit(isTrial: boolean): Admission {
    this.inflight++;
    this.stats.admitted++;
    let released = false;
    return {
      ok: true,
      release: (result: PspResult) => {
        if (released) return;
        released = true;
        this.inflight--;
        if (isTrial) this.trialInFlight = false;
        this.record(result, isTrial);
      },
    };
  }

  private record(result: PspResult, isTrial: boolean) {
    if (result === 'ok') {
      this.consecutiveFailures = 0;
      if (this.state === 'half_open' && isTrial) this.state = 'closed';
      return;
    }
    this.stats.failures++;
    this.consecutiveFailures++;
    if ((this.state === 'half_open' && isTrial) || (this.state === 'closed' && this.consecutiveFailures >= this.opts.failureThreshold)) {
      this.state = 'open';
      this.openedAt = this.now();
      this.stats.timesOpened++;
    }
  }

  snapshot() {
    return {
      state: this.state,
      inflight: this.inflight,
      maxInflight: this.opts.maxInflight,
      consecutiveFailures: this.consecutiveFailures,
      failureThreshold: this.opts.failureThreshold,
      cooldownMs: this.opts.cooldownMs,
      ...this.stats,
    };
  }
}
