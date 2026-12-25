export type Listener<T> = (news: T) => void;

export class Topic<T> {
  private readonly listeners = new Set<Listener<T>>();

  /** Gives back a function that ends the subscription. */
  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  publish(news: T): void {
    for (const listener of this.listeners) listener(news);
  }
}

// The shop does not know who is listening, or how many.
export class Shop {
  readonly backInStock = new Topic<string>();

  refill(product: string): void {
    // … save the new stock …
    this.backInStock.publish(product);
  }
}
