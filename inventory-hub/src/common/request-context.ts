import { AsyncLocalStorage } from 'node:async_hooks';

export interface CurrentUser { id: string; email: string; isAdmin: boolean }

export interface QueryHit { database: string; queries: number; ms: number }
export interface CacheHit { key: string; hit: boolean }

/**
 * Facts about the request being handled, available anywhere without passing
 * them through every method. Node's AsyncLocalStorage keeps one per request.
 */
export class RequestContext {
  user: CurrentUser | null = null;
  readonly queries = new Map<string, QueryHit>();
  readonly cache: CacheHit[] = [];

  constructor(
    readonly requestId: string,
    /** True = read from the primary, because this user just changed something. */
    public strongReads: boolean,
  ) {}

  recordQuery(database: string, ms: number): void {
    const hit = this.queries.get(database) ?? { database, queries: 0, ms: 0 };
    hit.queries += 1;
    hit.ms += ms;
    this.queries.set(database, hit);
  }

  private static readonly storage = new AsyncLocalStorage<RequestContext>();
  static run<T>(ctx: RequestContext, fn: () => T): T { return this.storage.run(ctx, fn); }
  static current(): RequestContext | undefined { return this.storage.getStore(); }
}
