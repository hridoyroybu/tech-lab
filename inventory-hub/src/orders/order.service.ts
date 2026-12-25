import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { QueryFailedError, type EntityManager } from 'typeorm';
import { CustomerService } from '../catalog/customer.service';
import { ProductService } from '../catalog/product.service';
import { ConflictError, DomainError } from '../common/errors';
import { Money } from '../common/money';
import { RequestContext } from '../common/request-context';
import { DatabaseService } from '../database/database.service';
import { Order, OrderLine, OrderSaga, Reservation, Shipment } from '../database/entities';
import { ShardRouter } from '../database/shard-router';
import { CreateOrderDto, OrderLineDto, UpdateOrderDto } from './order.dto';
import { OrderRepository } from './order.repository';

/** Creating, viewing, editing and deleting orders. Stock is handled by OrderWorkflow. */
@Injectable()
export class OrderService {
  constructor(
    private readonly databases: DatabaseService,
    private readonly router: ShardRouter,
    private readonly products: ProductService,
    private readonly customers: CustomerService,
  ) {}

  /**
   * With an Idempotency-Key, sending the same order again (double click, lost
   * answer) returns the first order instead of creating a second one.
   */
  async create(dto: CreateOrderDto, idempotencyKey?: string): Promise<{ order: OrderView; created: boolean }> {
    const shardId = await this.router.shardOfRegion(dto.regionId);
    const key = idempotencyKey ? `${RequestContext.current()?.user?.id ?? ''}:${idempotencyKey}`.slice(0, 200) : null;
    const hash = createHash('sha256').update(JSON.stringify(dto)).digest('hex');

    const earlier = key && await this.findByKey(key, hash);
    if (earlier) return { order: earlier, created: false };

    const lines = await this.buildLines(dto.lines);
    try {
      const orderId = await this.customers.whileExists(dto.customerId, customer => this.databases.write(shardId, async em => {
        const order = em.create(Order, {
          orderId: await this.nextId(em, dto.regionId),
          regionId: dto.regionId,
          customerId: customer.customerId, customerName: customer.name, customerSegment: customer.segment,
          status: 'pending', priority: dto.priority, note: dto.note ?? null,
          orderDate: dto.orderDate ?? new Date().toISOString().slice(0, 10),
          remoteShards: [], allocationId: null, idempotencyKey: key, requestHash: key && hash,
        });
        order.setLines(lines);
        await em.save(order);
        return order.orderId;
      }));
      return { order: await this.get(orderId), created: true };
    } catch (err) {
      // Two identical requests at the same moment: the unique index let only one through.
      const duplicate = key && err instanceof QueryFailedError && (err.driverError as { code?: string }).code === '23505';
      const first = duplicate ? await this.findByKey(key, hash) : null;
      if (!first) throw err;
      return { order: first, created: false };
    }
  }

  async get(orderId: string): Promise<OrderView> {
    const home = await this.router.shardOfId(orderId);
    const order = await this.databases.read(home, em => OrderRepository.find(em, orderId));
    // Parcels are stored where the storage is, so an order can have some in another shard.
    const { results, unavailable } = await this.databases.readAll(async (em, shardId) => ({
      shardId,
      reservations: await em.find(Reservation, { where: { orderId }, order: { lineNo: 'ASC', storageId: 'ASC' } }),
      shipments: await em.find(Shipment, { where: { orderId }, order: { shipmentId: 'ASC' } }),
    }), [home, ...order.remoteShards]);
    return {
      ...OrderService.summary(order),
      homeShard: home,
      lines: order.lines.map(l => ({
        lineNo: l.lineNo, sku: l.sku, productName: l.productName, quantity: l.quantity,
        unitPrice: Money.toDollars(l.unitPriceCents), allocatedQty: l.allocatedQty, shippedQty: l.shippedQty,
      })),
      reservations: results.flatMap(r => r.value.reservations.map(x => ({
        lineNo: x.lineNo, sku: x.sku, storageId: x.storageId, quantity: x.quantity, status: x.status, shardId: r.shardId,
      }))),
      shipments: results.flatMap(r => r.value.shipments.map(s => ({
        shipmentId: s.shipmentId, storageId: s.storageId, units: s.units, status: s.status, shardId: r.shardId,
      }))),
      unavailableShards: unavailable,
    };
  }

  async update(orderId: string, dto: UpdateOrderDto): Promise<OrderView> {
    const shardId = await this.router.shardOfId(orderId);
    const lines = await this.buildLines(dto.lines);
    await this.customers.whileExists(dto.customerId, customer => this.databases.write(shardId, async em => {
      const order = await OrderRepository.lock(em, orderId);
      if (dto.version !== undefined && dto.version !== order.version) {
        throw new ConflictError('Someone else changed this order. Reload and try again.', 'CHANGED_MEANWHILE');
      }
      order.assertCan('edit');
      Object.assign(order, {
        customerId: customer.customerId, customerName: customer.name, customerSegment: customer.segment,
        priority: dto.priority, note: dto.note ?? null, orderDate: dto.orderDate ?? order.orderDate,
        status: 'pending', // the products may have changed, so "backordered" is no longer known to be true
      });
      await em.delete(OrderLine, { orderId });
      order.setLines(lines);
      await em.save(order);
    }));
    return this.get(orderId);
  }

  async remove(orderId: string): Promise<void> {
    await this.databases.write(await this.router.shardOfId(orderId), async em => {
      const order = await OrderRepository.lock(em, orderId);
      order.assertCan('delete');
      if (await em.existsBy(OrderSaga, { orderId })) {
        throw new ConflictError(`${orderId} still has stock being given back. Try again in a moment.`);
      }
      await em.delete(Order, { orderId });
    });
  }

  static summary(o: Order) {
    return {
      orderId: o.orderId, regionId: o.regionId, customerId: o.customerId, customerName: o.customerName,
      customerSegment: o.customerSegment, status: o.status, priority: o.priority, orderDate: o.orderDate,
      note: o.note, units: o.units, total: Money.toDollars(o.totalCents), remoteShards: o.remoteShards,
      createdAt: o.createdAt, version: o.version,
    };
  }

  /** Name and price are copied onto the line, so the order never changes when the catalog does. */
  private async buildLines(lines: OrderLineDto[]): Promise<OrderLine[]> {
    const products = await this.products.requireActive(lines.map(l => l.sku));
    return lines.map((l, i) => Object.assign(new OrderLine(), {
      lineNo: i + 1, sku: l.sku, quantity: l.quantity, allocatedQty: 0, shippedQty: 0,
      productName: products.get(l.sku)!.name, unitPriceCents: products.get(l.sku)!.unitPriceCents,
    }));
  }

  /** Asks every shard: the same key with another region would otherwise create a second order there. */
  private async findByKey(key: string, hash: string): Promise<OrderView | null> {
    this.databases.useNewestData();
    const { results } = await this.databases.readAll(em => em.findOneBy(Order, { idempotencyKey: key }));
    const order = results.find(r => r.value)?.value;
    if (!order) return null;
    if (order.requestHash !== hash) {
      throw new DomainError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different order.');
    }
    return this.get(order.orderId);
  }

  private async nextId(em: EntityManager, regionId: string): Promise<string> {
    const [{ id }] = await em.query(`SELECT nextval('order_seq') AS id`) as { id: string }[];
    return `${regionId}-ORD-${id}`;
  }
}

export type OrderSummary = ReturnType<typeof OrderService.summary>;
export interface OrderView extends OrderSummary {
  homeShard: number;
  lines: { lineNo: number; sku: string; productName: string; quantity: number; unitPrice: number; allocatedQty: number; shippedQty: number }[];
  reservations: { lineNo: number; sku: string; storageId: string; quantity: number; status: string; shardId: number }[];
  shipments: { shipmentId: string; storageId: string; units: number; status: string; shardId: number }[];
  unavailableShards: number[];
}
