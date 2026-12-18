/** person → cents. In balances: plus = gets money back, minus = owes money. */
export type Amounts = Map<string, number>;

// ── How to split one bill: one class per rule ─────────────────

export interface SplitRule {
  readonly name: string;
  /** The shares always add up to exactly `cents`. */
  split(cents: number): Amounts;
}

export class EqualSplit implements SplitRule {
  readonly name = 'equally';
  constructor(private readonly people: string[]) {
    if (people.length === 0) throw new Error('Choose at least one person');
  }

  split(cents: number): Amounts {
    return shareOut(cents, new Map(this.people.map(p => [p, 1])));
  }
}

export class PercentSplit implements SplitRule {
  readonly name = 'by percent';
  constructor(private readonly percents: Amounts) {
    if (total(percents) !== 100) throw new Error('The percentages must add up to 100');
  }

  split(cents: number): Amounts { return shareOut(cents, this.percents); }
}

export class ExactSplit implements SplitRule {
  readonly name = 'exact amounts';
  constructor(private readonly amounts: Amounts) {}

  split(cents: number): Amounts {
    if (total(this.amounts) !== cents) throw new Error(`The amounts must add up to ${cents} cents`);
    return new Map(this.amounts);
  }
}

/** 100 cents for 3 people = 34 + 33 + 33. No cent gets lost, no cent appears from nowhere. */
function shareOut(cents: number, weights: Amounts): Amounts {
  const sum = total(weights);
  const shares: Amounts = new Map([...weights].map(([p, w]) => [p, Math.floor((cents * w) / sum)]));
  let left = cents - total(shares);
  for (const [person, weight] of weights) {
    if (left === 0) break;
    if (weight === 0) continue;
    shares.set(person, (shares.get(person) ?? 0) + 1);
    left--;
  }
  return shares;
}

const total = (amounts: Amounts) => [...amounts.values()].reduce((a, b) => a + b, 0);

// ── The group: a list of expenses. Everything else is calculated ──

export class Expense {
  readonly shares: Amounts;

  constructor(readonly title: string, readonly paidBy: string, readonly cents: number, readonly rule: SplitRule) {
    if (!Number.isInteger(cents) || cents <= 0) throw new Error('The amount must be a whole number of cents above 0');
    this.shares = rule.split(cents);
  }
}

export interface Payment { from: string; to: string; cents: number }

export class Group {
  private readonly expenses: Expense[] = [];

  constructor(readonly members: readonly string[]) {}

  add(expense: Expense): void {
    const unknown = [expense.paidBy, ...expense.shares.keys()].find(p => !this.members.includes(p));
    if (unknown) throw new Error(`${unknown} is not in this group`);
    this.expenses.push(expense);
  }

  get history(): readonly Expense[] { return this.expenses; }

  /** Always adds up to zero: what one person gets, the others owe. */
  balances(): Amounts {
    const balance: Amounts = new Map(this.members.map(m => [m, 0]));
    const change = (person: string, cents: number) => balance.set(person, (balance.get(person) ?? 0) + cents);
    for (const e of this.expenses) {
      change(e.paidBy, e.cents);
      e.shares.forEach((cents, person) => change(person, -cents));
    }
    return balance;
  }

  /** The person who owes most pays the person who gets most, until all is settled. */
  settleUp(): Payment[] {
    const open = [...this.balances()].map(([person, cents]) => ({ person, cents }));
    const payments: Payment[] = [];
    for (;;) {
      open.sort((a, b) => a.cents - b.cents);
      const debtor = open[0];
      const receiver = open[open.length - 1];
      if (!debtor || debtor.cents === 0) return payments;

      const cents = Math.min(-debtor.cents, receiver.cents);
      debtor.cents += cents;
      receiver.cents -= cents;
      payments.push({ from: debtor.person, to: receiver.person, cents });
    }
  }
}
