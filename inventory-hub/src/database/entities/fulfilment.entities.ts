import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

// Reservations, shipments and movements live in the shard of the STORAGE,
// which can differ from the shard of the order they belong to.

/** "3 units of this product at this storage are kept for that order line." */
@Entity('reservations')
export class Reservation {
  @PrimaryColumn({ name: 'order_id', type: 'text' }) orderId: string;
  @PrimaryColumn({ name: 'line_no', type: 'int' }) lineNo: number;
  @PrimaryColumn({ name: 'storage_id', type: 'text' }) storageId: string;
  /** The allocation attempt that made it, so one attempt can be undone on its own. */
  @PrimaryColumn({ name: 'allocation_id', type: 'uuid' }) allocationId: string;
  @Column({ type: 'text' }) sku: string;
  @Column({ type: 'int' }) quantity: number;
  @Column({ type: 'text', default: 'held' }) status: 'held' | 'shipped';
}

export const SHIPMENT_STATUSES = ['created', 'packed', 'shipped'] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** One parcel: what one storage sends for one order. */
@Entity('shipments')
export class Shipment {
  @PrimaryColumn({ name: 'shipment_id', type: 'text' }) shipmentId: string;
  @Column({ name: 'order_id', type: 'text' }) orderId: string;
  @Column({ name: 'storage_id', type: 'text' }) storageId: string;
  @Column({ name: 'allocation_id', type: 'uuid' }) allocationId: string;
  @Column({ type: 'int' }) units: number;
  @Column({ type: 'text', default: 'created' }) status: ShipmentStatus;
  @Column({ name: 'created_at', type: 'timestamptz', precision: 3, default: () => 'now()' }) createdAt: Date;
  @Column({ name: 'shipped_at', type: 'timestamptz', precision: 3, nullable: true }) shippedAt: Date | null;
}

export type MovementReason = 'receive' | 'remove' | 'count' | 'reserve' | 'release' | 'ship';

/** Append-only history: every stock change, never edited or deleted. */
@Entity('stock_movements')
export class StockMovement {
  @PrimaryGeneratedColumn({ name: 'movement_id', type: 'bigint' }) movementId: string;
  @Column({ name: 'storage_id', type: 'text' }) storageId: string;
  @Column({ type: 'text' }) sku: string;
  @Column({ type: 'text' }) reason: MovementReason;
  @Column({ name: 'delta_on_hand', type: 'int', default: 0 }) deltaOnHand: number;
  @Column({ name: 'delta_reserved', type: 'int', default: 0 }) deltaReserved: number;
  @Column({ type: 'text', nullable: true }) ref: string | null;
  @Column({ type: 'text', nullable: true }) note: string | null;
  @Column({ name: 'created_at', type: 'timestamptz', precision: 3, default: () => 'now()' }) createdAt: Date;
}

/**
 * - allocate: reserve the missing units in other shards, or undo everything
 * - undo:     give back what an abandoned allocation may have reserved elsewhere
 * - the rest: repeat the same step in every shard that holds stock for the order
 */
export type SagaKind = 'allocate' | 'undo' | 'ship' | 'release' | 'cancel';

/**
 * Unfinished work that spans two databases. It is saved in the same
 * transaction as the order change, so a crash can never lose it: the worker
 * finds the row and finishes the job.
 */
@Entity('order_sagas')
export class OrderSaga {
  @PrimaryColumn({ name: 'saga_id', type: 'uuid' }) sagaId: string;
  @Column({ name: 'order_id', type: 'text' }) orderId: string;
  @Column({ type: 'text' }) kind: SagaKind;
  @Column({ type: 'int', default: 0 }) attempts: number;
  /** Nobody else may work on it before this time (a lease). */
  @Column({ name: 'next_run_at', type: 'timestamptz' }) nextRunAt: Date;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError: string | null;
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' }) createdAt: Date;
}

/** The other shard's memory of an allocation: makes "reserve" and "undo" safe to repeat. */
@Entity('saga_participants')
export class SagaParticipant {
  @PrimaryColumn({ name: 'saga_id', type: 'uuid' }) sagaId: string;
  @Column({ type: 'text' }) outcome: 'reserved' | 'cancelled';
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' }) createdAt: Date;
}
