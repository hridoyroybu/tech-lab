import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { DatabaseUnavailableError, isConnectionError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { AppConfig } from '../config/app-config';
import { CATALOG_ENTITIES, SHARD_ENTITIES } from './entities';
import { ManagedDatabase } from './managed-database';
import { ReplicaWatch } from './replica-watch';
import { CatalogInitial1765800000000 } from './migrations/1-catalog-initial';
import { ShardInitial1765800000001 } from './migrations/2-shard-initial';

type ShardWork<T> = (em: EntityManager, shardId: number) => Promise<T>;

export interface ScatterResult<T> {
  results: { shardId: number; value: T }[];
  /** Shards that could not answer at all (neither primary nor read copy). */
  unavailable: number[];
}

/**
 * The only class that knows the database connections. Everyone else asks for
 * "the catalog" or "shard 1" and does not care about URLs, pools or copies.
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly catalogDb: ManagedDatabase;
  private readonly primaries = new Map<number, ManagedDatabase>();
  private readonly replicas = new Map<number, ManagedDatabase>();
  private readonly watches = new Map<number, ReplicaWatch>();

  constructor(config: AppConfig) {
    const { poolSize } = config;
    this.catalogDb = new ManagedDatabase({
      name: 'catalog', url: config.catalogUrl, poolSize,
      entities: CATALOG_ENTITIES, migrations: [CatalogInitial1765800000000],
    });
    for (const shard of config.shards) {
      this.primaries.set(shard.id, new ManagedDatabase({
        name: `shard-${shard.id}`, url: shard.primaryUrl, poolSize,
        entities: SHARD_ENTITIES, migrations: [ShardInitial1765800000001],
      }));
      if (shard.replicaUrl) {
        const replica = new ManagedDatabase({
          name: `shard-${shard.id}-copy`, url: shard.replicaUrl, poolSize, entities: SHARD_ENTITIES,
        });
        this.replicas.set(shard.id, replica);
        this.watches.set(shard.id, new ReplicaWatch(replica));
      }
    }
  }

  get shardIds(): number[] { return [...this.primaries.keys()]; }
  hasReplica(shardId: number): boolean { return this.replicas.has(shardId); }

  catalog(): Promise<DataSource> { return this.catalogDb.connection(); }
  primary(shardId: number): Promise<DataSource> { return this.find(this.primaries, shardId).connection(); }
  replica(shardId: number): Promise<DataSource> { return this.find(this.replicas, shardId).connection(); }

  /** Changes always run in one transaction on the primary: all of it happens, or none. */
  async write<T>(shardId: number, work: (em: EntityManager) => Promise<T>): Promise<T> {
    return this.transaction(this.find(this.primaries, shardId), work);
  }

  /** The same for the catalog (products, customers). */
  async writeCatalog<T>(work: (em: EntityManager) => Promise<T>): Promise<T> {
    return this.transaction(this.catalogDb, work);
  }

  /** From here on this request reads from the primaries, never from a copy that may be a moment behind. */
  useNewestData(): void {
    const ctx = RequestContext.current();
    if (ctx) ctx.strongReads = true;
  }

  /**
   * Reads normally use the read-only copy, which takes work off the primary.
   * The copy can be a moment behind, so right after a change the user's own
   * reads go to the primary. The same when the copy stopped following. If one
   * of the two is down, the other one answers: slightly old data beats an error.
   */
  async read<T>(shardId: number, work: ShardWork<T>): Promise<T> {
    const primary = this.find(this.primaries, shardId);
    const replica = this.replicas.get(shardId);
    const strong = RequestContext.current()?.strongReads ?? false;
    const useCopy = !strong && await this.watches.get(shardId)?.isFollowing();
    const order = !replica ? [primary] : useCopy ? [replica, primary] : [primary, replica];

    let lastError: unknown;
    for (const db of order) {
      try {
        return await work((await db.connection()).manager, shardId);
      } catch (err) {
        if (!isConnectionError(err)) throw err;
        lastError = err;
      }
    }
    throw new DatabaseUnavailableError(primary.name, lastError);
  }

  /** Asks every shard at the same time ("scatter") so the caller can combine the answers ("gather"). */
  async readAll<T>(work: ShardWork<T>, shardIds = this.shardIds): Promise<ScatterResult<T>> {
    const settled = await Promise.allSettled(shardIds.map(id => this.read(id, work)));
    const out: ScatterResult<T> = { results: [], unavailable: [] };
    settled.forEach((result, i) => {
      const shardId = shardIds[i]!;
      if (result.status === 'fulfilled') out.results.push({ shardId, value: result.value });
      else if (isConnectionError(result.reason)) out.unavailable.push(shardId);
      else throw result.reason;
    });
    return out;
  }

  /** For safety checks ("is this product used anywhere?"), where a missing answer must stop the action. */
  async requireAll<T>(work: ShardWork<T>): Promise<T[]> {
    return Promise.all(this.shardIds.map(id => {
      const db = this.find(this.primaries, id);
      return this.translate(db, async () => work((await db.connection()).manager, id));
    }));
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.catalogDb, ...this.primaries.values(), ...this.replicas.values()].map(db => db.close()));
  }

  private async transaction<T>(db: ManagedDatabase, work: (em: EntityManager) => Promise<T>): Promise<T> {
    this.useNewestData(); // what this request reads next must include its own change
    return this.translate(db, async () => (await db.connection()).transaction(work));
  }

  private async translate<T>(db: ManagedDatabase, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      throw isConnectionError(err) ? new DatabaseUnavailableError(db.name, err) : err;
    }
  }

  private find(map: Map<number, ManagedDatabase>, shardId: number): ManagedDatabase {
    const db = map.get(shardId);
    if (!db) throw new Error(`No database configured for shard ${shardId}`);
    return db;
  }
}
