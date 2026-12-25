import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

interface Plan { 'Node Type': string; 'Index Name'?: string; Plans?: Plan[]; 'Shared Hit Blocks': number; 'Shared Read Blocks': number }
interface Measured { ms: number; pagesRead: number; steps: string[] }

const QUESTIONS = [
  {
    title: 'Newest backordered orders', index: 'idx_orders_status',
    sql: `SELECT * FROM orders WHERE status = 'backordered' ORDER BY created_at DESC, order_id DESC LIMIT 20`,
  },
  {
    title: 'Count orders where the customer name contains "chowdhury traders"', index: 'idx_orders_customer_search',
    sql: `SELECT COUNT(*) FROM orders WHERE customer_name ILIKE '%chowdhury traders%'`,
  },
  {
    title: 'Open one order by its id', index: 'orders_pkey',
    sql: `SELECT * FROM orders WHERE order_id = (SELECT order_id FROM orders ORDER BY created_at DESC, order_id DESC LIMIT 1)`,
  },
];

/** Runs the same query with and without indexes and lets PostgreSQL itself report the cost. */
@Injectable()
export class IndexLab {
  constructor(private readonly databases: DatabaseService) {}

  async compare(shardId = 0) {
    const results = [];
    for (const q of QUESTIONS) {
      results.push({ ...q, shardId, withIndex: await this.measure(shardId, q.sql, true), withoutIndex: await this.measure(shardId, q.sql, false) });
    }
    return results;
  }

  private measure(shardId: number, sql: string, useIndexes: boolean): Promise<Measured> {
    return this.databases.read(shardId, em => em.transaction(async tx => {
      // LOCAL = only inside this transaction, so other requests never notice.
      if (!useIndexes) await tx.query('SET LOCAL enable_indexscan = off; SET LOCAL enable_indexonlyscan = off; SET LOCAL enable_bitmapscan = off');
      const [row] = await tx.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`) as { 'QUERY PLAN': { Plan: Plan; 'Execution Time': number }[] }[];
      const { Plan: plan, 'Execution Time': ms } = row!['QUERY PLAN'][0]!;
      return { ms: Math.round(ms * 100) / 100, pagesRead: plan['Shared Hit Blocks'] + plan['Shared Read Blocks'], steps: this.steps(plan) };
    }));
  }

  private steps(plan: Plan): string[] {
    const name = plan['Index Name'] ? `${plan['Node Type']} (${plan['Index Name']})` : plan['Node Type'];
    return [name, ...(plan.Plans ?? []).flatMap(p => this.steps(p))];
  }
}
