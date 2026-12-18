import { Injectable } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { DatabaseService } from '../database/database.service';
import { OrderSaga } from '../database/entities';
import { ShardRouter } from '../database/shard-router';

export interface DatabaseHealth {
  up: boolean; sizeMb: number; connections: number;
  /** Counters since the database started, taken from PostgreSQL itself. */
  rowsRead: number; rowsWritten: number; cacheHitPct: number | null;
  lagSeconds: number | null;
  /** Only for a copy: is it receiving changes from its shard right now? */
  following: boolean | null;
}

const DOWN: DatabaseHealth = { up: false, sizeMb: 0, connections: 0, rowsRead: 0, rowsWritten: 0, cacheHitPct: null, lagSeconds: null, following: null };

/** Asks PostgreSQL about itself: size, rows, traffic and how far the read copy is behind. */
@Injectable()
export class ShardInspector {
  constructor(private readonly databases: DatabaseService, private readonly router: ShardRouter) {}

  async inspect() {
    const regions = await this.router.all();
    const [catalog, ...shards] = await Promise.all([
      this.health(() => this.databases.catalog()),
      ...this.databases.shardIds.map(async shardId => {
        const [primary, replica, rows, waitingSagas] = await Promise.all([
          this.health(() => this.databases.primary(shardId)),
          this.databases.hasReplica(shardId) ? this.health(() => this.databases.replica(shardId)) : null,
          this.rowCounts(shardId),
          this.databases.read(shardId, em => em.count(OrderSaga)).catch(() => null),
        ]);
        return { shardId, regions: regions.filter(r => r.shardId === shardId).map(r => r.name), primary, replica, rows, waitingSagas };
      }),
    ]);
    return { catalog, shards };
  }

  private async health(open: () => Promise<DataSource>): Promise<DatabaseHealth> {
    try {
      const [row] = await (await open()).query(`
        SELECT pg_database_size(current_database()) / 1048576.0 AS size_mb,
               numbackends, tup_fetched + tup_returned AS rows_read,
               tup_inserted + tup_updated + tup_deleted AS rows_written,
               100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0) AS hit_pct,
               CASE WHEN NOT pg_is_in_recovery() THEN NULL
                    WHEN pg_last_wal_receive_lsn() = pg_last_wal_replay_lsn() THEN 0
                    ELSE EXTRACT(EPOCH FROM now() - pg_last_xact_replay_timestamp()) END AS lag,
               CASE WHEN pg_is_in_recovery() THEN EXISTS (SELECT 1 FROM pg_stat_wal_receiver WHERE status = 'streaming') END AS following
        FROM pg_stat_database WHERE datname = current_database()`) as (Record<string, string | null> & { following: boolean | null })[];
      return {
        up: true, sizeMb: Math.round(Number(row!['size_mb'])), connections: Number(row!['numbackends']),
        rowsRead: Number(row!['rows_read']), rowsWritten: Number(row!['rows_written']),
        cacheHitPct: row!['hit_pct'] === null ? null : Math.round(Number(row!['hit_pct']) * 10) / 10,
        following: row!.following,
        lagSeconds: row!['lag'] === null ? null : Math.round(Number(row!['lag']) * 10) / 10,
      };
    } catch {
      return DOWN;
    }
  }

  /** Exact counts; on these table sizes that takes a few milliseconds. */
  private async rowCounts(shardId: number): Promise<{ table: string; rows: number }[]> {
    const tables = ['orders', 'order_lines', 'shipments', 'reservations', 'stock_movements', 'inventory', 'storages'];
    try {
      return await this.databases.read(shardId, async em => {
        const sql = tables.map(t => `SELECT '${t}' AS "table", COUNT(*)::int AS rows FROM ${t}`).join(' UNION ALL ');
        return em.query(sql) as Promise<{ table: string; rows: number }[]>;
      });
    } catch {
      return [];
    }
  }
}
