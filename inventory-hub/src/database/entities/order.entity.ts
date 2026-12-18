import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, VersionColumn } from 'typeorm';
import { ConflictError } from '../../common/errors';
import { bigintToNumber } from './column-types';

export const ORDER_STATUSES = ['pending', 'backordered', 'processing', 'allocated', 'shipped', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const PRIORITIES = ['standard', 'expedite', 'vip'] as const;
export type Priority = (typeof PRIORITIES)[number];
export type OrderAction = 'allocate' | 'ship' | 'release' | 'cancel' | 'edit' | 'delete';

/** The life of an order: which action is allowed in which status. */
const ALLOWED: Record<OrderAction, readonly OrderStatus[]> = {
  allocate: ['pending', 'backordered'],
  ship: ['allocated'],
  release: ['allocated'],
  cancel: ['pending', 'backordered', 'allocated'],
  edit: ['pending', 'backordered'],
  delete: ['pending', 'backordered', 'cancelled'],
};

@Entity('orders')
export class Order {
  /** "DHK-ORD-1042": the region prefix tells us which shard has it. */
  @PrimaryColumn({ name: 'order_id', type: 'text' }) orderId: string;
  @Column({ name: 'region_id', type: 'text' }) regionId: string;
  @Column({ name: 'customer_id', type: 'text' }) customerId: string;
  /** Copied from the catalog, so a search needs only one database. */
  @Column({ name: 'customer_name', type: 'text' }) customerName: string;
  @Column({ name: 'customer_segment', type: 'text' }) customerSegment: string;
  @Column({ type: 'text' }) status: OrderStatus;
  @Column({ type: 'text' }) priority: Priority;
  @Column({ name: 'order_date', type: 'date' }) orderDate: string;
  @Column({ type: 'text', nullable: true }) note: string | null;
  @Column({ type: 'int' }) units: number;
  @Column({ name: 'total_cents', type: 'bigint', transformer: bigintToNumber }) totalCents: number;
  /** The current set of reservations, in every shard. Null = nothing reserved. */
  @Column({ name: 'allocation_id', type: 'uuid', nullable: true }) allocationId: string | null;
  /** Other shards (not the order's own) that hold stock for this order. */
  @Column({ name: 'remote_shards', type: 'int', array: true }) remoteShards: number[];
  @Column({ name: 'idempotency_key', type: 'text', nullable: true }) idempotencyKey: string | null;
  @Column({ name: 'request_hash', type: 'text', nullable: true }) requestHash: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz', precision: 3 }) createdAt: Date;
  @VersionColumn() version: number;

  @OneToMany(() => OrderLine, line => line.order, { cascade: ['insert', 'update'] }) lines: OrderLine[];

  can(action: OrderAction): boolean { return ALLOWED[action].includes(this.status); }

  assertCan(action: OrderAction): void {
    if (this.can(action)) return;
    throw new ConflictError(this.status === 'processing'
      ? `${this.orderId} is still being processed. Wait a moment and try again.`
      : `${this.orderId} is ${this.status}, so this is not possible: ${action}.`);
  }

  /** Replaces the lines and recalculates the totals. */
  setLines(lines: OrderLine[]): void {
    this.lines = lines;
    this.units = lines.reduce((n, l) => n + l.quantity, 0);
    this.totalCents = lines.reduce((n, l) => n + l.quantity * l.unitPriceCents, 0);
  }

  /** Work in other shards has started; nobody can change the order until it is done. */
  markProcessing(): void { this.status = 'processing'; }

  markAllocated(allocationId: string, remoteShards: number[]): void {
    this.lines.forEach(l => { l.allocatedQty = l.quantity; });
    this.allocationId = allocationId;
    this.remoteShards = remoteShards;
    this.status = 'allocated';
  }

  /** All or nothing: an order we can't fill completely keeps no stock. */
  markBackordered(): void { this.giveBackAll('backordered'); }
  markReleased(): void { this.giveBackAll('pending'); }
  markCancelled(): void { this.giveBackAll('cancelled'); }

  markShipped(): void {
    this.lines.forEach(l => { l.shippedQty = l.quantity; });
    this.status = 'shipped';
  }

  private giveBackAll(status: OrderStatus): void {
    this.lines.forEach(l => { l.allocatedQty = 0; });
    this.allocationId = null;
    this.remoteShards = [];
    this.status = status;
  }
}

@Entity('order_lines')
export class OrderLine {
  @PrimaryColumn({ name: 'order_id', type: 'text' }) orderId: string;
  @PrimaryColumn({ name: 'line_no', type: 'int' }) lineNo: number;
  @Column({ type: 'text' }) sku: string;
  @Column({ name: 'product_name', type: 'text' }) productName: string;
  @Column({ type: 'int' }) quantity: number;
  /** The price on the day of the order. Later price changes don't touch it. */
  @Column({ name: 'unit_price_cents', type: 'int' }) unitPriceCents: number;
  /** Units set aside for this line (stays set after shipping). */
  @Column({ name: 'allocated_qty', type: 'int', default: 0 }) allocatedQty: number;
  @Column({ name: 'shipped_qty', type: 'int', default: 0 }) shippedQty: number;

  @ManyToOne(() => Order, order => order.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;
}
