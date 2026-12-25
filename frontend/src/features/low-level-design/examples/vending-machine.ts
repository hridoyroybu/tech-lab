export interface Product { readonly code: string; readonly name: string; readonly cents: number; stock: number }

/** What the customer gets back after pressing a button. */
export interface Outcome { message: string; product?: Product; coins?: number[] }

// ── The coins inside the machine ──────────────────────────────

export class CoinBox {
  private readonly count = new Map<number, number>();

  constructor(coins: number[] = []) { coins.forEach(c => this.add(c)); }

  add(coin: number): void { this.count.set(coin, (this.count.get(coin) ?? 0) + 1); }

  /** Takes coins out that add up to exactly `cents`, or returns null if that is impossible. */
  take(cents: number): number[] | null {
    const coins = this.findCoins(cents, [...this.count.keys()].sort((a, b) => b - a));
    coins?.forEach(c => this.count.set(c, (this.count.get(c) ?? 0) - 1));
    return coins;
  }

  /** Tries many big coins first, then fewer: 60 = 20+20+20 when 50+10 is not possible. */
  private findCoins(cents: number, kinds: number[]): number[] | null {
    if (cents === 0) return [];
    if (kinds.length === 0) return null;
    const [biggest, ...smaller] = kinds;
    const most = Math.min(this.count.get(biggest) ?? 0, Math.floor(cents / biggest));
    for (let n = most; n >= 0; n--) {
      const rest = this.findCoins(cents - n * biggest, smaller);
      if (rest) return [...Array<number>(n).fill(biggest), ...rest];
    }
    return null;
  }
}

// ── One class per state. Each answers: "what does this button do NOW?" ──

export type StateName = 'waiting' | 'has-money' | 'out-of-service';

interface MachineState {
  readonly name: StateName;
  insert(m: VendingMachine, coin: number): Outcome;
  choose(m: VendingMachine, code: string): Outcome;
  cancel(m: VendingMachine): Outcome;
}

class Waiting implements MachineState {
  readonly name = 'waiting';

  insert(m: VendingMachine, coin: number): Outcome {
    m.accept(coin);
    m.become(new HasMoney());
    return { message: `You paid ${m.paid} cents` };
  }
  choose(): Outcome { return { message: 'Please insert a coin first' }; }
  cancel(): Outcome { return { message: 'Nothing to give back' }; }
}

class HasMoney implements MachineState {
  readonly name = 'has-money';

  insert(m: VendingMachine, coin: number): Outcome {
    m.accept(coin);
    return { message: `You paid ${m.paid} cents` };
  }

  choose(m: VendingMachine, code: string): Outcome {
    const product = m.find(code);
    if (!product || product.stock === 0) return { message: 'Sold out, choose something else' };
    if (m.paid < product.cents) return { message: `${product.name} costs ${product.cents}, please add ${product.cents - m.paid}` };

    const change = m.coins.take(m.paid - product.cents);
    if (!change) return { message: 'No change left: pay the exact amount or cancel' };

    product.stock--;
    m.finish();
    return { message: `Enjoy your ${product.name}`, product, coins: change };
  }

  cancel(m: VendingMachine): Outcome {
    const coins = m.coins.take(m.paid) ?? [];
    m.finish();
    return { message: 'Cancelled, here is your money', coins };
  }
}

class OutOfService implements MachineState {
  readonly name = 'out-of-service';
  private readonly sorry: Outcome = { message: 'Out of service' };

  insert(_: VendingMachine, coin: number): Outcome { return { ...this.sorry, coins: [coin] }; }
  choose(): Outcome { return this.sorry; }
  cancel(): Outcome { return this.sorry; }
}

// ── The machine itself has no "if (state === ...)" ────────────

export class VendingMachine {
  private state: MachineState = new Waiting();
  paid = 0;

  constructor(readonly products: Product[], readonly coins: CoinBox) {}

  get stateName(): StateName { return this.state.name; }

  // The buttons: pass the question on to the current state.
  insert(coin: number): Outcome { return this.state.insert(this, coin); }
  choose(code: string): Outcome { return this.state.choose(this, code); }
  cancel(): Outcome { return this.state.cancel(this); }

  /** The service key of the technician. Money already paid goes back first. */
  setOutOfService(broken: boolean): Outcome {
    const outcome = this.cancel();
    this.become(broken ? new OutOfService() : new Waiting());
    return { ...outcome, message: broken ? 'Out of service' : 'Ready' };
  }

  // Small helpers for the state classes.
  find(code: string): Product | undefined { return this.products.find(p => p.code === code); }
  accept(coin: number): void { this.coins.add(coin); this.paid += coin; }
  become(state: MachineState): void { this.state = state; }
  finish(): void { this.paid = 0; this.become(new Waiting()); }
}
