import { Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { ProductService } from '../catalog/product.service';
import { DatabaseUnavailableError } from '../common/errors';
import { Money } from '../common/money';
import { DatabaseService } from '../database/database.service';
import {
  CustomerTotalsView, DailyActivityView, FillRateView, InventoryItem, ORDER_STATUSES, OrderLine,
  OrderPipelineView, ProductDemandView, REPORT_VIEWS, Storage, type Order, type Product,
} from '../database/entities';
import { InsightWriter, type StorageUsage } from './insight-writer';
import { ShortageCalculator, type OpenLine } from './shortage-calculator';
import { StockHealth } from './stock-health';

const CACHE_SECONDS = 10;
const LIST_LIMIT = 50;

/**
 * "How is the business doing right now?" Every shard answers the same questions
 * about its own data; this class adds the answers together.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly databases: DatabaseService,
    private readonly cache: CacheService,
    private readonly products: ProductService,
    private readonly shortages: ShortageCalculator,
    private readonly stockHealth: StockHealth,
    private readonly insights: InsightWriter,
  ) {}

  /** `stale` = a database is down and this is the last good answer. */
  async get() {
    const { value, stale } = await this.cache.rememberWithFallback('dashboard', CACHE_SECONDS, () => this.build());
    return { ...value, stale };
  }

  private async build() {
    const [reports, products] = await Promise.all([this.everyShard(em => this.shardReport(em)), this.products.all()]);
    const bySku = new Map(products.map(p => [p.sku, p]));
    const inventory = reports.flatMap(r => r.value.inventory);

    const pipeline = this.pipeline(reports.flatMap(r => r.value.pipeline));
    const storages = reports.flatMap(r => r.value.storages.map(s => this.storageUsage(s, r.shardId, inventory, bySku)));
    const health = this.stockHealth.evaluate(this.healthInput(products, inventory, reports.flatMap(r => r.value.demand)));
    const short = health.filter(h => h.status === 'short').map(h => h.sku);
    const risk = this.shortages.calculate(await this.openLines(short), new Map(health.map(h => [h.sku, h.available])));

    const stat = (status: string) => pipeline.find(p => p.status === status)!;
    const ordered = sum(reports, r => r.value.fill.orderedUnits);
    const covered = sum(reports, r => r.value.fill.coveredUnits);
    const kpis = {
      openOrders: stat('pending').orders + stat('backordered').orders,
      openValue: stat('pending').value + stat('backordered').value,
      readyOrders: stat('allocated').orders,
      readyValue: stat('allocated').value,
      shippedOrders: stat('shipped').orders,
      shippedValue: stat('shipped').value,
      fillRatePct: ordered ? Math.round((covered / ordered) * 1000) / 10 : null,
      orderedUnits: ordered,
      coveredUnits: covered,
      stockValue: sum(storages, s => s.stockValue),
      atRiskOrders: risk.orders.length,
      valueAtRisk: sum(risk.orders, o => o.value),
      productsNeedingAction: health.filter(h => h.status !== 'ok').length,
    };

    return {
      generatedAt: new Date().toISOString(),
      kpis, pipeline, storages,
      trend: this.trend(reports.map(r => r.value.activity)),
      stockHealth: health,
      blockers: risk.blockers.slice(0, LIST_LIMIT),
      atRiskOrders: risk.orders.slice(0, LIST_LIMIT),
      customers: this.topCustomers(reports.flatMap(r => r.value.customers)),
      insights: this.insights.write({ ...kpis, storages, health, blockers: risk.blockers }),
      sql: REPORT_VIEWS,
    };
  }

  private async shardReport(em: EntityManager) {
    const [pipeline, fill, activity, demand, customers, storages, inventory] = await Promise.all([
      em.find(OrderPipelineView), em.find(FillRateView), em.find(DailyActivityView), em.find(ProductDemandView),
      em.find(CustomerTotalsView), em.find(Storage, { order: { pickPriority: 'ASC', storageId: 'ASC' } }), em.find(InventoryItem),
    ]);
    return { pipeline, fill: fill[0]!, activity, demand, customers, storages, inventory };
  }

  /** Every status is always listed, in the order an order goes through them. */
  private pipeline(rows: OrderPipelineView[]) {
    return ORDER_STATUSES.map(status => {
      const own = rows.filter(r => r.status === status);
      return { status, orders: sum(own, r => r.orders), units: sum(own, r => r.units), value: Money.toDollars(sum(own, r => r.valueCents)) };
    });
  }

  private storageUsage(s: Storage, shardId: number, inventory: InventoryItem[], products: Map<string, Product>): StorageUsage {
    const items = inventory.filter(i => i.storageId === s.storageId);
    const onHand = sum(items, i => i.onHand);
    return {
      storageId: s.storageId, regionId: s.regionId, name: s.name, shardId, capacity: s.capacityUnits,
      onHand, reserved: sum(items, i => i.reserved), free: sum(items, i => i.available),
      usedPct: Math.round((onHand / s.capacityUnits) * 1000) / 10,
      stockValue: Money.toDollars(sum(items, i => i.onHand * (products.get(i.sku)?.unitPriceCents ?? 0))),
    };
  }

  private healthInput(products: Product[], inventory: InventoryItem[], demand: ProductDemandView[]) {
    const stock = groupBySku(inventory);
    const wanted = groupBySku(demand);
    return products.filter(p => !p.archived).map(p => {
      const items = stock.get(p.sku) ?? [];
      const needs = wanted.get(p.sku) ?? [];
      return {
        sku: p.sku, name: p.name, reorderPoint: p.reorderPoint,
        onHand: sum(items, i => i.onHand), reserved: sum(items, i => i.reserved),
        openDemand: sum(needs, d => d.openDemand), openOrders: sum(needs, d => d.openOrders), shipped14d: sum(needs, d => d.shipped14d),
      };
    });
  }

  /** Waiting lines, only for products that are short. The others can be filled, so there is nothing to find. */
  private async openLines(skus: string[]): Promise<OpenLine[]> {
    if (!skus.length) return [];
    const perShard = await this.everyShard(em => em.createQueryBuilder(OrderLine, 'l').innerJoinAndSelect('l.order', 'o')
      .where({ sku: In(skus) }).andWhere(`o.status IN ('pending', 'backordered')`).getMany());
    return perShard.flatMap(r => r.value).map(l => this.toOpenLine(l, l.order));
  }

  private toOpenLine(l: OrderLine, o: Order): OpenLine {
    return {
      orderId: o.orderId, sku: l.sku, need: l.quantity - l.allocatedQty, priority: o.priority,
      orderDate: o.orderDate, customerName: o.customerName, orderValue: Money.toDollars(o.totalCents),
    };
  }

  private trend(perShard: DailyActivityView[][]) {
    const days = [...new Set(perShard.flat().map(d => d.day))].sort();
    return days.map(day => {
      const rows = perShard.flat().filter(d => d.day === day);
      return {
        day, ordersCreated: sum(rows, d => d.ordersCreated),
        unitsReceived: sum(rows, d => d.unitsReceived), unitsShipped: sum(rows, d => d.unitsShipped),
      };
    });
  }

  /**
   * One customer can have orders in both shards. Taking only each shard's own
   * top 8 could miss someone who is 9th in both, so all totals are added first.
   */
  private topCustomers(rows: CustomerTotalsView[]) {
    const totals = new Map<string, { customerId: string; name: string; segment: string; orders: number; value: number; shippedValue: number }>();
    for (const r of rows) {
      const t = totals.get(r.customerId) ?? { customerId: r.customerId, name: r.customerName, segment: r.segment, orders: 0, value: 0, shippedValue: 0 };
      t.orders += r.orders;
      t.value += Money.toDollars(r.valueCents);
      t.shippedValue += Money.toDollars(r.shippedCents);
      totals.set(r.customerId, t);
    }
    return [...totals.values()].sort((a, b) => b.value - a.value).slice(0, 8);
  }

  /** Half a dashboard would show wrong totals, so every shard must answer. */
  private async everyShard<T>(work: (em: EntityManager) => Promise<T>) {
    const { results, unavailable } = await this.databases.readAll(work);
    if (unavailable.length) throw new DatabaseUnavailableError(`shard-${unavailable[0]}`);
    return results;
  }
}

/** Rounded to cents, because adding many decimals leaves tails like 10.050000001. */
function sum<T>(rows: T[], pick: (row: T) => number): number {
  return Math.round(rows.reduce((n, r) => n + pick(r), 0) * 100) / 100;
}

function groupBySku<T extends { sku: string }>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.sku);
    if (group) group.push(row); else groups.set(row.sku, [row]);
  }
  return groups;
}
