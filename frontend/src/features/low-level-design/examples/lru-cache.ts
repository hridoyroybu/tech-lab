// ── A list that can move any item to the front in one step ────

class Entry<K, V> {
  newer: Entry<K, V> | null = null;
  older: Entry<K, V> | null = null;
  constructor(readonly key: K, public value: V) {}
}

/** Newest at the front, oldest at the back. Every action touches only a few links. */
class RecencyList<K, V> {
  private newest: Entry<K, V> | null = null;
  private oldest: Entry<K, V> | null = null;

  addNewest(entry: Entry<K, V>): void {
    entry.older = this.newest;
    entry.newer = null;
    if (this.newest) this.newest.newer = entry;
    this.newest = entry;
    this.oldest ??= entry;
  }

  remove(entry: Entry<K, V>): void {
    if (entry.newer) entry.newer.older = entry.older; else this.newest = entry.older;
    if (entry.older) entry.older.newer = entry.newer; else this.oldest = entry.newer;
  }

  get last(): Entry<K, V> | null { return this.oldest; }

  *[Symbol.iterator](): Generator<Entry<K, V>> {
    for (let e = this.newest; e; e = e.older) yield e;
  }
}

// ── The cache = a Map to find an item + the list to know its age ──

export class LruCache<K, V> {
  private readonly byKey = new Map<K, Entry<K, V>>();
  private readonly order = new RecencyList<K, V>();

  constructor(
    private readonly capacity: number,
    private readonly onEvict: (key: K, value: V) => void = () => undefined,
  ) {
    if (capacity < 1) throw new Error('Capacity must be at least 1');
  }

  get(key: K): V | undefined {
    const entry = this.byKey.get(key);
    if (!entry) return undefined;
    this.makeNewest(entry); // reading counts as using
    return entry.value;
  }

  set(key: K, value: V): void {
    const existing = this.byKey.get(key);
    if (existing) {
      existing.value = value;
      this.makeNewest(existing);
      return;
    }
    if (this.byKey.size === this.capacity) this.evictOldest();
    const entry = new Entry(key, value);
    this.byKey.set(key, entry);
    this.order.addNewest(entry);
  }

  /** Newest first. For showing the content; does not count as using. */
  entries(): [K, V][] { return [...this.order].map(e => [e.key, e.value]); }

  private makeNewest(entry: Entry<K, V>): void {
    this.order.remove(entry);
    this.order.addNewest(entry);
  }

  private evictOldest(): void {
    const entry = this.order.last;
    if (!entry) return;
    this.order.remove(entry);
    this.byKey.delete(entry.key);
    this.onEvict(entry.key, entry.value);
  }
}
