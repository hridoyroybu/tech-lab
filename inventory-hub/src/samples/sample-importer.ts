import { Injectable } from '@nestjs/common';
import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { DatabaseService } from '../database/database.service';
import {
  Customer, InventoryItem, Order, OrderLine, Product, Reservation, Shipment, StockMovement, Storage,
} from '../database/entities';
import { ShardRouter } from '../database/shard-router';
import { SampleGenerator, type SampleOrder, type SampleStock } from './sample-generator';

type Progress = (percent: number, message: string) => Promise<void>;
type Row = Record<string, unknown>;

const SHARD_TABLES = 'saga_participants, order_sagas, stock_movements, shipments, reservations, order_lines, orders, inventory, storages';
const ORDERS_PER_BATCH = 1000;
const ROWS_PER_INSERT = 2000; // PostgreSQL allows 65,535 values in one statement

/** Empties all inventory tables and fills them with generated data. Runs in the worker. */
@Injectable()
export class SampleImporter {
  constructor(
    private readonly databases: DatabaseService,
    private readonly router: ShardRouter,
    private readonly cache: CacheService,
  ) {}

  async clear(): Promise<void> {
    for (const shardId of this.databases.shardIds) {
      await this.databases.write(shardId, async em => {
        await em.query(`TRUNCATE ${SHARD_TABLES}`);
        await em.query(`SELECT setval('order_seq', 1001, false), setval('shipment_seq', 1001, false)`);
      });
    }
    const catalog = (await this.databases.catalog()).manager;
    await catalog.query('TRUNCATE products, customers');
    await catalog.query(`SELECT setval('customer_seq', 1001, false)`);
    await this.cache.forget('products', 'dashboard', 'dashboard:last-good');
  }

  async load(orderCount: number, report: Progress): Promise<void> {
    await report(0, 'Removing old data');
    await this.clear();
    const sample = new SampleGenerator(orderCount, await this.router.all());

    await report(1, 'Saving products, customers and storages');
    const catalog = (await this.databases.catalog()).manager;
    await this.insert(catalog, Product, sample.products);
    await this.insert(catalog, Customer, sample.customers);
    await catalog.query(`SELECT setval('customer_seq', $1)`, [1000 + sample.customers.length]);
    for (const shardId of this.databases.shardIds) {
      const own = sample.storages.filter(s => s.shardId === shardId);
      await this.databases.write(shardId, em => this.insert(em, Storage, own.map(s => ({
        storageId: s.storageId, regionId: s.regionId, name: s.name, pickPriority: s.pickPriority,
        capacityUnits: 10_000_000, version: 1, // the real capacity is set at the end, when the stock is known
      }))));
    }

    const shipmentNumbers = new Map(this.databases.shardIds.map(id => [id, 1001]));
    let batch: SampleOrder[] = [];
    let saved = 0;
    for (const order of sample.orders()) {
      batch.push(order);
      if (batch.length < ORDERS_PER_BATCH && saved + batch.length < orderCount) continue;
      await this.saveOrders(batch, shipmentNumbers);
      saved += batch.length;
      batch = [];
      await report(Math.round((saved / orderCount) * 90), `${saved.toLocaleString('en-US')} of ${orderCount.toLocaleString('en-US')} orders`);
    }

    await report(92, 'Saving stock');
    const stock = sample.stock();
    for (const shardId of this.databases.shardIds) {
      await this.saveStock(shardId, stock.filter(s => s.storage.shardId === shardId));
      await this.databases.write(shardId, em => em.query(
        `SELECT setval('order_seq', $1), setval('shipment_seq', $2)`,
        [Math.max(1001, sample.lastOrderNumber(shardId)), shipmentNumbers.get(shardId)]));
    }

    await report(97, 'Updating statistics');
    // After a big load the planner must learn the new sizes, or it picks slow query plans.
    await Promise.all(this.databases.shardIds.map(async id => (await this.databases.primary(id)).query('ANALYZE')));
    await catalog.query('ANALYZE products, customers');
    await this.cache.forget('products', 'dashboard', 'dashboard:last-good');
  }

  private async saveOrders(batch: SampleOrder[], shipmentNumbers: Map<number, number>): Promise<void> {
    await Promise.all(this.databases.shardIds.map(shardId => this.databases.write(shardId, async em => {
      const home = batch.filter(o => o.shardId === shardId);
      await this.insert(em, Order, home.map(o => this.orderRow(o)));
      await this.insert(em, OrderLine, home.flatMap(o => this.lineRows(o)));

      // Reservations, parcels and movements belong to the storage's shard, which may be another one.
      const fulfilment = batch.flatMap(o => this.fulfilmentRows(o, shardId, shipmentNumbers));
      await this.insert(em, Reservation, fulfilment.flatMap(f => f.reservations));
      await this.insert(em, Shipment, fulfilment.map(f => f.shipment));
      await this.insert(em, StockMovement, fulfilment.flatMap(f => f.movements));
    })));
  }

  private orderRow(o: SampleOrder): Row {
    const remote = new Set(o.lines.flatMap(l => (l.storage && l.storage.shardId !== o.shardId ? [l.storage.shardId] : [])));
    return {
      orderId: o.orderId, regionId: o.regionId, customerId: o.customer.customerId, customerName: o.customer.name,
      customerSegment: o.customer.segment, status: o.status, priority: o.priority,
      orderDate: o.createdAt.toISOString().slice(0, 10), note: null,
      units: o.lines.reduce((n, l) => n + l.quantity, 0),
      totalCents: o.lines.reduce((n, l) => n + l.quantity * l.unitPriceCents, 0),
      allocationId: o.lines.some(l => l.storage) ? o.allocationId : null, remoteShards: [...remote],
      idempotencyKey: null, requestHash: null, createdAt: o.createdAt, version: 1,
    };
  }

  private lineRows(o: SampleOrder): Row[] {
    return o.lines.map(l => ({
      orderId: o.orderId, lineNo: l.lineNo, sku: l.sku, productName: l.productName, quantity: l.quantity, unitPriceCents: l.unitPriceCents,
      allocatedQty: l.storage ? l.quantity : 0, shippedQty: o.status === 'shipped' ? l.quantity : 0,
    }));
  }

  /** One parcel per storage, with the reservations inside it and the stock history they caused. */
  private fulfilmentRows(o: SampleOrder, shardId: number, numbers: Map<number, number>) {
    const storages = new Set(o.lines.flatMap(l => (l.storage?.shardId === shardId ? [l.storage] : [])));
    const shipped = o.status === 'shipped';
    return [...storages].map(storage => {
      const lines = o.lines.filter(l => l.storage === storage);
      const number = numbers.get(shardId)!;
      numbers.set(shardId, number + 1);
      const base = { orderId: o.orderId, allocationId: o.allocationId, storageId: storage.storageId };
      const move = (l: (typeof lines)[number], reason: string, deltaOnHand: number, deltaReserved: number, createdAt: Date) =>
        ({ storageId: storage.storageId, sku: l.sku, reason, deltaOnHand, deltaReserved, ref: o.orderId, note: null, createdAt });
      return {
        reservations: lines.map(l => ({ ...base, lineNo: l.lineNo, sku: l.sku, quantity: l.quantity, status: shipped ? 'shipped' : 'held' })),
        shipment: {
          ...base, shipmentId: `${storage.regionId}-SHP-${number}`, units: lines.reduce((n, l) => n + l.quantity, 0),
          status: shipped ? 'shipped' : number % 3 === 0 ? 'packed' : 'created', createdAt: o.createdAt, shippedAt: shipped ? o.finishedAt : null,
        },
        movements: lines.flatMap(l => [
          move(l, 'reserve', 0, l.quantity, o.createdAt),
          ...(shipped ? [move(l, 'ship', -l.quantity, -l.quantity, o.finishedAt)] : []),
        ]),
      };
    });
  }

  /** Receives exactly what was shipped plus what is still there, so history and stock always agree. */
  private async saveStock(shardId: number, stock: SampleStock[]): Promise<void> {
    const now = Date.now();
    const DAY = 86_400_000;
    await this.databases.write(shardId, async em => {
      await this.insert(em, InventoryItem, stock.map(s => ({ storageId: s.storage.storageId, sku: s.sku, onHand: s.onHand, reserved: s.reserved })));
      await this.insert(em, StockMovement, stock.flatMap((s, i) => {
        const total = s.onHand + s.shipped;
        const recent = Math.floor(total * 0.1);
        return [
          { quantity: total - recent, daysAgo: 181 },
          { quantity: recent, daysAgo: i % 30 },
        ].filter(r => r.quantity > 0).map(r => ({
          storageId: s.storage.storageId, sku: s.sku, reason: 'receive', deltaOnHand: r.quantity, deltaReserved: 0,
          ref: null, note: 'Sample delivery', createdAt: new Date(now - r.daysAgo * DAY),
        }));
      }));
      const storageIds = [...new Set(stock.map(s => s.storage.storageId))];
      for (const [i, storageId] of storageIds.entries()) {
        const used = stock.filter(s => s.storage.storageId === storageId).reduce((n, s) => n + s.onHand, 0);
        const fullness = [0.55, 0.72, 0.9][i % 3]!;
        await em.update(Storage, { storageId }, { capacityUnits: Math.max(100, Math.ceil(used / fullness / 100) * 100) });
      }
    });
  }

  private async insert(em: EntityManager, table: EntityTarget<ObjectLiteral>, rows: object[]): Promise<void> {
    for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
      await em.createQueryBuilder().insert().into(table).values(rows.slice(i, i + ROWS_PER_INSERT)).updateEntity(false).execute();
    }
  }
}
