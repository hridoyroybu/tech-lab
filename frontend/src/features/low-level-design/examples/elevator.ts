export type Direction = 'up' | 'down';
export type ElevatorState = 'idle' | 'moving-up' | 'moving-down' | 'doors-open';

// ── One elevator: keeps going in one direction, then turns around ──

export class Elevator {
  private readonly stops = new Set<number>();
  private direction: Direction | null = null;
  private doorsOpen = false;

  constructor(readonly name: string, public floor = 0) {}

  get state(): ElevatorState {
    if (this.doorsOpen) return 'doors-open';
    return this.direction ? `moving-${this.direction}` : 'idle';
  }

  get plannedStops(): number[] { return [...this.stops].sort((a, b) => a - b); }

  addStop(floor: number): void { this.stops.add(floor); }

  /** One tick of the clock: open doors, close doors, or move one floor. */
  step(): void {
    this.doorsOpen = this.stops.delete(this.floor);
    this.direction = this.nextDirection();
    if (this.doorsOpen || !this.direction) return;
    this.floor += this.direction === 'up' ? 1 : -1;
  }

  /** How many floors until it reaches `floor`, if it first finishes its current direction? */
  distanceTo(floor: number): number {
    const direct = Math.abs(floor - this.floor);
    const isAhead = this.direction === 'up' ? floor >= this.floor : floor <= this.floor;
    if (!this.direction || isAhead) return direct;

    const turn = this.direction === 'up' ? Math.max(...this.stops) : Math.min(...this.stops);
    return Math.abs(turn - this.floor) + Math.abs(turn - floor);
  }

  private nextDirection(): Direction | null {
    const above = [...this.stops].some(s => s > this.floor);
    const below = [...this.stops].some(s => s < this.floor);
    if (this.direction === 'up' && above) return 'up';
    if (this.direction === 'down' && below) return 'down';
    return above ? 'up' : below ? 'down' : null;
  }
}

// ── Which elevator answers a call? This rule can be swapped ───

export interface Dispatcher {
  readonly name: string;
  choose(elevators: readonly Elevator[], floor: number): Elevator;
}

/** Sends the elevator that will be there first. */
export class NearestElevator implements Dispatcher {
  readonly name = 'Nearest elevator';
  choose(elevators: readonly Elevator[], floor: number): Elevator {
    return elevators.reduce((best, e) => (e.distanceTo(floor) < best.distanceTo(floor) ? e : best));
  }
}

/** Simple turns: A, B, A, B. Fair, but not fast. */
export class TakeTurns implements Dispatcher {
  readonly name = 'Take turns';
  private next = 0;
  choose(elevators: readonly Elevator[]): Elevator { return elevators[this.next++ % elevators.length]; }
}

// ── The building connects the buttons to the elevators ────────

export class Building {
  constructor(
    readonly floors: number,
    readonly elevators: readonly Elevator[],
    public dispatcher: Dispatcher,
  ) {}

  /** Somebody on a floor presses the button. */
  call(floor: number): Elevator {
    this.check(floor);
    const coming = this.elevators.find(e => e.plannedStops.includes(floor));
    if (coming) return coming; // pressing five times does not send five elevators

    const elevator = this.dispatcher.choose(this.elevators, floor);
    elevator.addStop(floor);
    return elevator;
  }

  /** Somebody inside an elevator chooses a floor. */
  goTo(elevator: Elevator, floor: number): void {
    this.check(floor);
    elevator.addStop(floor);
  }

  tick(): void { this.elevators.forEach(e => e.step()); }

  private check(floor: number): void {
    if (!Number.isInteger(floor) || floor < 0 || floor >= this.floors) throw new Error(`There is no floor ${floor}`);
  }
}
