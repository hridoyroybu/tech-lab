/**
 * Money is stored as whole cents, because 0.1 + 0.2 is not exactly 0.3 in
 * floating point. Dollars exist only at the edge (what the API shows).
 */
export class Money {
  static toCents(dollars: number): number { return Math.round(dollars * 100); }
  static toDollars(cents: number): number { return cents / 100; }
}
