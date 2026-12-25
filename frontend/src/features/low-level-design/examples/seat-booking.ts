export type SeatStatus = 'free' | 'held' | 'booked';

/** Passed in from outside, so a test can move the time forward. */
export interface Clock { now(): number }

export interface PaymentGateway {
  charge(userId: string, cents: number): Promise<{ ok: boolean }>;
}

export interface Hold { readonly id: string; readonly userId: string; readonly seatIds: string[]; readonly until: number }
export interface Booking { readonly id: string; readonly userId: string; readonly seatIds: string[]; readonly cents: number }

// ── One seat: only the seat decides if it can be taken ────────

export class Seat {
  private heldBy: string | null = null; // hold id
  private heldUntil = 0;
  private bookingId: string | null = null;

  constructor(readonly id: string, readonly cents: number) {}

  status(now: number): SeatStatus {
    if (this.bookingId) return 'booked';
    return this.heldBy && this.heldUntil > now ? 'held' : 'free'; // an old hold simply stops counting
  }

  isHeldBy(holdId: string, now: number): boolean {
    return this.status(now) === 'held' && this.heldBy === holdId;
  }

  hold(holdId: string, until: number): void { this.heldBy = holdId; this.heldUntil = until; }
  release(): void { this.heldBy = null; }
  book(bookingId: string): void { this.bookingId = bookingId; this.heldBy = null; }
}

// ── All seats of one show: all or nothing ─────────────────────

export class SeatMap {
  constructor(readonly seats: readonly Seat[]) {}

  pick(ids: string[]): Seat[] {
    return ids.map(id => {
      const seat = this.seats.find(s => s.id === id);
      if (!seat) throw new Error(`There is no seat ${id}`);
      return seat;
    });
  }

  /** Holds every seat or none. Two friends never end up with half a booking. */
  tryHold(ids: string[], holdId: string, now: number, until: number): boolean {
    const seats = this.pick(ids);
    if (seats.some(s => s.status(now) !== 'free')) return false;
    seats.forEach(s => s.hold(holdId, until));
    return true;
  }
}

// ── The steps of a booking ────────────────────────────────────

export type ConfirmResult =
  | { ok: true; booking: Booking }
  | { ok: false; reason: 'hold-expired' | 'card-declined' };

const HOLD_MS = 5 * 60_000;
const PAYMENT_MS = 2 * 60_000;

export class BookingService {
  private readonly holds = new Map<string, Hold>();
  private nextId = 1;

  constructor(
    readonly map: SeatMap,
    private readonly gateway: PaymentGateway,
    private readonly clock: Clock,
  ) {}

  /** Step 1: keep the seats for five minutes. Null = somebody was faster. */
  hold(userId: string, seatIds: string[]): Hold | null {
    const now = this.clock.now();
    const hold: Hold = { id: `H${this.nextId++}`, userId, seatIds, until: now + HOLD_MS };
    if (!this.map.tryHold(seatIds, hold.id, now, hold.until)) return null;
    this.holds.set(hold.id, hold);
    return hold;
  }

  /** Step 2: pay, then make the seats yours for good. */
  async confirm(holdId: string): Promise<ConfirmResult> {
    const now = this.clock.now();
    const hold = this.holds.get(holdId);
    const seats = hold ? this.map.pick(hold.seatIds) : [];
    if (!hold || !seats.every(s => s.isHeldBy(holdId, now))) return { ok: false, reason: 'hold-expired' };

    this.holds.delete(holdId); // a double click finds no hold, so it cannot pay twice
    // Keep the seats safe while the bank thinks, even if the five minutes end now.
    seats.forEach(s => s.hold(holdId, Math.max(hold.until, now + PAYMENT_MS)));

    const cents = seats.reduce((sum, s) => sum + s.cents, 0);
    const payment = await this.gateway.charge(hold.userId, cents);
    if (!payment.ok) {
      seats.forEach(s => s.release());
      return { ok: false, reason: 'card-declined' };
    }

    const booking: Booking = { id: `B${this.nextId++}`, userId: hold.userId, seatIds: hold.seatIds, cents };
    seats.forEach(s => s.book(booking.id));
    return { ok: true, booking };
  }

  /** The customer changed their mind. */
  cancel(holdId: string): void {
    const hold = this.holds.get(holdId);
    if (!hold) return;
    this.holds.delete(holdId);
    const now = this.clock.now();
    this.map.pick(hold.seatIds).filter(s => s.isHeldBy(holdId, now)).forEach(s => s.release());
  }
}
