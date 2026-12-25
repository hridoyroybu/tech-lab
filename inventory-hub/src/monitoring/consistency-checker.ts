import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface Check { name: string; explanation: string; ok: boolean | null; problems: number }

const LEDGER = `
  SELECT COUNT(*)::int AS n FROM inventory i
  FULL JOIN (SELECT storage_id, sku, SUM(delta_on_hand) AS h, SUM(delta_reserved) AS r FROM stock_movements GROUP BY 1, 2) m
    ON m.storage_id = i.storage_id AND m.sku = i.sku
  WHERE COALESCE(i.on_hand, 0) <> COALESCE(m.h, 0) OR COALESCE(i.reserved, 0) <> COALESCE(m.r, 0)`;

const RESERVED = `
  SELECT COUNT(*)::int AS n FROM inventory i
  LEFT JOIN (SELECT storage_id, sku, SUM(quantity) AS q FROM reservations WHERE status = 'held' GROUP BY 1, 2) r
    ON r.storage_id = i.storage_id AND r.sku = i.sku
  WHERE i.reserved <> COALESCE(r.q, 0)`;

const COVERED = `
  SELECT COUNT(*)::int AS n FROM order_lines l JOIN orders o ON o.order_id = l.order_id
  WHERE (o.status IN ('allocated', 'shipped') AND l.allocated_qty <> l.quantity)
     OR (o.status IN ('pending', 'backordered', 'cancelled') AND l.allocated_qty <> 0)`;

/** Proves the numbers are right: what every table says must agree with the others. */
@Injectable()
export class ConsistencyChecker {
  constructor(private readonly databases: DatabaseService) {}

  async run(): Promise<Check[]> {
    return Promise.all([
      this.check('Stock matches its history', 'Adding up every stock movement gives exactly the stock we have now.', LEDGER),
      this.check('Reserved units match reservations', 'Units marked as reserved equal the reservations held for orders.', RESERVED),
      this.check('Orders match their lines', 'Allocated and shipped orders are fully covered; waiting orders hold nothing.', COVERED),
      this.crossShard(),
    ]);
  }

  private async check(name: string, explanation: string, sql: string): Promise<Check> {
    const perShard = await this.databases.requireAll(async em => Number((await em.query(sql) as { n: number }[])[0]!.n)).catch(() => null);
    const problems = perShard?.reduce((a, b) => a + b, 0) ?? 0;
    return { name, explanation, ok: perShard ? problems === 0 : null, problems };
  }

  /** The one thing no single database can check: units reserved anywhere = units the orders say they have. */
  private async crossShard(): Promise<Check> {
    const name = 'Shards agree with each other';
    const explanation = 'Units reserved or shipped in all shards together equal what the orders in all shards say.';
    const perShard = await this.databases.requireAll(async em => (await em.query(`
      SELECT (SELECT COALESCE(SUM(quantity), 0) FROM reservations)::int AS reserved,
             (SELECT COALESCE(SUM(allocated_qty), 0) FROM order_lines)::int AS covered,
             (SELECT COUNT(*) FROM order_sagas)::int AS unfinished`) as { reserved: number; covered: number; unfinished: number }[])[0]!).catch(() => null);
    if (!perShard || perShard.some(r => r.unfinished > 0)) {
      return { name, explanation: `${explanation} (Can't be judged now: a shard is down or an order is in progress.)`, ok: null, problems: 0 };
    }
    const difference = Math.abs(perShard.reduce((n, r) => n + r.reserved - r.covered, 0));
    return { name, explanation, ok: difference === 0, problems: difference };
  }
}
