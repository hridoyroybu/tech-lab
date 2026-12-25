import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn, VersionColumn } from 'typeorm';

// Tables of the CATALOG database: small data that every region shares.

/** Which shard holds which region. This table IS the sharding rule. */
@Entity('regions')
export class Region {
  @PrimaryColumn({ name: 'region_id', type: 'text' }) regionId: string;
  @Column({ type: 'text' }) name: string;
  @Column({ name: 'shard_id', type: 'int' }) shardId: number;
}

@Entity('products')
export class Product {
  @PrimaryColumn({ type: 'text' }) sku: string;
  @Column({ type: 'text' }) name: string;
  @Column({ type: 'text' }) category: string;
  @Column({ name: 'unit_price_cents', type: 'int' }) unitPriceCents: number;
  @Column({ name: 'reorder_point', type: 'int' }) reorderPoint: number;
  /** Archived products stay for old orders but can't be ordered or received. */
  @Column({ type: 'boolean', default: false }) archived: boolean;
  @VersionColumn() version: number;
}

export const SEGMENTS = ['consumer', 'business', 'enterprise'] as const;
export type Segment = (typeof SEGMENTS)[number];

@Entity('customers')
export class Customer {
  @PrimaryColumn({ name: 'customer_id', type: 'text' }) customerId: string;
  @Column({ type: 'text' }) name: string;
  @Column({ type: 'text' }) email: string;
  @Column({ type: 'text' }) segment: Segment;
  @Column({ type: 'text' }) city: string;
  @VersionColumn() version: number;
}

export type ImportStatus = 'queued' | 'running' | 'done' | 'failed';

/** Sample imports run in the worker; this row is the queue and the progress bar. */
@Entity('import_jobs')
export class ImportJob {
  @PrimaryGeneratedColumn({ name: 'job_id', type: 'int' }) jobId: number;
  @Column({ name: 'order_count', type: 'int' }) orderCount: number;
  @Column({ type: 'text', default: 'queued' }) status: ImportStatus;
  @Column({ type: 'int', default: 0 }) progress: number;
  @Column({ type: 'text', default: '' }) message: string;
  @Column({ name: 'created_at', type: 'timestamptz', precision: 3, default: () => 'now()' }) createdAt: Date;
  @Column({ name: 'finished_at', type: 'timestamptz', precision: 3, nullable: true }) finishedAt: Date | null;
}

/** Ids of gateway requests already used (stops a captured request being replayed). */
@Entity('gateway_nonces')
export class GatewayNonce {
  @PrimaryColumn({ name: 'request_id', type: 'text' }) requestId: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
}

export const CATALOG_ENTITIES = [Region, Product, Customer, ImportJob, GatewayNonce];
