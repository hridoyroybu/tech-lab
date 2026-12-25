export interface Product { name: string; cents: number; stars: number; sold: number }

// The promise: compare two products. (Less than 0 = a comes first.)
export type Order = (a: Product, b: Product) => number;

export const cheapestFirst: Order = (a, b) => a.cents - b.cents;
export const bestRated: Order = (a, b) => b.stars - a.stars;
export const bestSeller: Order = (a, b) => b.sold - a.sold;

export class ProductList {
  constructor(private products: Product[], private order: Order = cheapestFirst) {}

  use(order: Order): void { this.order = order; }          // swap it while the program runs

  show(): string[] {
    return [...this.products].sort(this.order).map(p => p.name);
  }
}
