/** From small to big: a vehicle fits a spot of its own size or bigger. */
export const SIZES = ['motorcycle', 'car', 'truck'] as const;
export type Size = (typeof SIZES)[number];

export interface Vehicle { readonly plate: string; readonly size: Size }

// ── The spot knows its own rules ──────────────────────────────

export class Spot {
  private vehicle: Vehicle | null = null;

  constructor(readonly id: string, readonly floor: number, readonly size: Size) {}

  get parked(): Vehicle | null { return this.vehicle; }

  fits(v: Vehicle): boolean {
    return this.vehicle === null && SIZES.indexOf(this.size) >= SIZES.indexOf(v.size);
  }

  park(v: Vehicle): void {
    if (!this.fits(v)) throw new Error(`${v.plate} cannot use spot ${this.id}`);
    this.vehicle = v;
  }

  release(): void { this.vehicle = null; }
}

export interface Ticket {
  readonly id: string;
  readonly vehicle: Vehicle;
  readonly spot: Spot;
  readonly enteredAt: Date;
}

// ── Two things that will change: how to pick a spot, how to price ──

export interface SpotPicker {
  pick(spots: readonly Spot[], vehicle: Vehicle): Spot | undefined;
}

/** Takes the first free spot. The list starts at the entrance. */
export class NearestFirst implements SpotPicker {
  pick(spots: readonly Spot[], vehicle: Vehicle): Spot | undefined {
    return spots.find(s => s.fits(vehicle));
  }
}

/** Keeps the big spots free for big vehicles. */
export class SmallestFit implements SpotPicker {
  pick(spots: readonly Spot[], vehicle: Vehicle): Spot | undefined {
    return spots
      .filter(s => s.fits(vehicle))
      .sort((a, b) => SIZES.indexOf(a.size) - SIZES.indexOf(b.size))[0];
  }
}

export interface PricePlan {
  /** Money is counted in cents, so there are no rounding surprises. */
  price(size: Size, minutes: number): number;
}

/** Every started hour counts. */
export class HourlyPrice implements PricePlan {
  constructor(private readonly centsPerHour: Record<Size, number>) {}

  price(size: Size, minutes: number): number {
    return Math.ceil(minutes / 60) * this.centsPerHour[size];
  }
}

/** Wraps any other plan and gives the first minutes for free. */
export class FreeMinutes implements PricePlan {
  constructor(private readonly free: number, private readonly plan: PricePlan) {}

  price(size: Size, minutes: number): number {
    return minutes <= this.free ? 0 : this.plan.price(size, minutes);
  }
}

// ── The front desk: the only class the outside world talks to ──

export class ParkingLot {
  private readonly tickets = new Map<string, Ticket>();
  private nextTicket = 1;

  constructor(
    readonly spots: readonly Spot[],
    private readonly picker: SpotPicker,
    private readonly prices: PricePlan,
  ) {}

  /** Returns null when there is no suitable spot: that is normal, not an error. */
  enter(vehicle: Vehicle, now: Date): Ticket | null {
    if (this.openTickets.some(t => t.vehicle.plate === vehicle.plate)) {
      throw new Error(`${vehicle.plate} is already inside`);
    }
    const spot = this.picker.pick(this.spots, vehicle);
    if (!spot) return null;

    spot.park(vehicle);
    const ticket: Ticket = { id: `T${this.nextTicket++}`, vehicle, spot, enteredAt: now };
    this.tickets.set(ticket.id, ticket);
    return ticket;
  }

  /** Frees the spot and returns the price in cents. */
  leave(ticketId: string, now: Date): number {
    const ticket = this.tickets.get(ticketId);
    if (!ticket) throw new Error(`Ticket ${ticketId} is unknown or already used`);

    const minutes = Math.ceil((now.getTime() - ticket.enteredAt.getTime()) / 60_000);
    ticket.spot.release();
    this.tickets.delete(ticketId);
    return this.prices.price(ticket.vehicle.size, minutes);
  }

  get openTickets(): Ticket[] { return [...this.tickets.values()]; }
}
