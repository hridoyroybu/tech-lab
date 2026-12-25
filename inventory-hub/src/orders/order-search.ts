import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import { mergeNewest, type Page } from '../common/paging';
import { likePattern } from '../common/sql';
import { DatabaseService } from '../database/database.service';
import { Order, OrderLine } from '../database/entities';
import { ShardRouter } from '../database/shard-router';
import { OrderQuery } from './order.dto';
import { OrderService, type OrderSummary } from './order.service';

/**
 * Order list with filters. Without a region every shard is asked and the
 * answers are merged; with a region only that region's shard is asked.
 */
@Injectable()
export class OrderSearch {
  constructor(private readonly databases: DatabaseService, private readonly router: ShardRouter) {}

  async search(query: OrderQuery): Promise<Page<OrderSummary>> {
    const shardIds = query.regionId ? [await this.router.shardOfRegion(query.regionId)] : undefined;
    const regionIds = (await this.router.all()).map(r => r.regionId);
    const { results, unavailable } = await this.databases.readAll(async em => {
      const filtered = this.filter(em.createQueryBuilder(Order, 'o'), query, regionIds);
      const [total, rows] = await Promise.all([filtered.clone().getCount(), this.page(filtered.clone(), query).getMany()]);
      return { total, rows };
    }, shardIds);

    const { items, nextCursor } = mergeNewest(results.map(r => r.value.rows), query.limit, o => o.orderId);
    return {
      items: items.map(OrderService.summary),
      total: results.reduce((n, r) => n + r.value.total, 0),
      nextCursor,
      unavailableShards: unavailable,
    };
  }

  private filter(qb: SelectQueryBuilder<Order>, query: OrderQuery, regionIds: string[]): SelectQueryBuilder<Order> {
    if (query.q) this.filterText(qb, query.q, regionIds);
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.priority) qb.andWhere('o.priority = :priority', { priority: query.priority });
    if (query.regionId) qb.andWhere('o.regionId = :regionId', { regionId: query.regionId });
    if (query.customerId) qb.andWhere('o.customerId = :customerId', { customerId: query.customerId });
    if (query.from) qb.andWhere('o.orderDate >= :from', { from: query.from });
    if (query.to) qb.andWhere('o.orderDate <= :to', { to: query.to });
    if (query.sku) {
      qb.andWhere(sub => `EXISTS ${sub.subQuery().select('1').from(OrderLine, 'l')
        .where('l.order_id = o.order_id AND l.sku = :sku').getQuery()}`, { sku: query.sku });
    }
    return qb;
  }

  /** "1042" → that number in any region; "DHK-ORD-10" → ids starting so; anything else → customer name. */
  private filterText(qb: SelectQueryBuilder<Order>, text: string, regionIds: string[]): void {
    if (/^\d+$/.test(text)) {
      qb.andWhere('o.orderId IN (:...ids)', { ids: regionIds.map(r => `${r}-ORD-${text}`) });
    } else if (/^[a-z]{3}-/i.test(text) && regionIds.includes(ShardRouter.regionOf(text))) {
      qb.andWhere('o.orderId LIKE :prefix', { prefix: likePattern(text.toUpperCase()).slice(1) });
    } else {
      qb.andWhere('o.customerName ILIKE :name', { name: likePattern(text) });
    }
  }

  private page(qb: SelectQueryBuilder<Order>, query: OrderQuery): SelectQueryBuilder<Order> {
    if (query.cursor) {
      qb.andWhere('(o.createdAt, o.orderId) < (:createdAt, :id)', { createdAt: query.cursor.createdAt, id: query.cursor.id });
    }
    // One row more than needed tells us whether there is a next page.
    return qb.orderBy('o.createdAt', 'DESC').addOrderBy('o.orderId', 'DESC').limit(query.limit + 1);
  }
}
