import type { MigrationInterface, QueryRunner } from 'typeorm';
import { REPORT_VIEWS } from '../entities/report.views';

/** Runs on every shard. Each index says which screen or job needs it. */
export class ShardInitial1765800000001 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE storages (
        storage_id     TEXT PRIMARY KEY,
        region_id      TEXT NOT NULL,
        name           TEXT NOT NULL,
        capacity_units INT  NOT NULL CHECK (capacity_units > 0),
        pick_priority  INT  NOT NULL CHECK (pick_priority > 0),
        version        INT  NOT NULL DEFAULT 1
      );

      CREATE TABLE inventory (
        storage_id TEXT NOT NULL REFERENCES storages,
        sku        TEXT NOT NULL,
        on_hand    INT  NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
        reserved   INT  NOT NULL DEFAULT 0 CHECK (reserved >= 0),
        PRIMARY KEY (storage_id, sku),
        CHECK (reserved <= on_hand)               -- last line of defence against overselling
      );
      CREATE INDEX idx_inventory_sku ON inventory (sku);                    -- "where is this product?"

      CREATE SEQUENCE order_seq START 1001;
      CREATE TABLE orders (
        order_id         TEXT PRIMARY KEY,
        region_id        TEXT NOT NULL,
        customer_id      TEXT NOT NULL,
        customer_name    TEXT NOT NULL,
        customer_segment TEXT NOT NULL,
        status           TEXT NOT NULL CHECK (status IN ('pending', 'backordered', 'processing', 'allocated', 'shipped', 'cancelled')),
        priority         TEXT NOT NULL CHECK (priority IN ('standard', 'expedite', 'vip')),
        order_date       DATE NOT NULL,
        note             TEXT,
        units            INT  NOT NULL CHECK (units > 0),
        total_cents      BIGINT NOT NULL CHECK (total_cents >= 0),
        allocation_id    UUID,
        remote_shards    INT[] NOT NULL DEFAULT '{}',
        idempotency_key  TEXT,
        request_hash     TEXT,
        created_at       TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
        version          INT  NOT NULL DEFAULT 1
      );
      -- Order list, newest first: alone, or with one filter in front.
      CREATE INDEX idx_orders_newest   ON orders (created_at DESC, order_id DESC);
      CREATE INDEX idx_orders_status   ON orders (status, created_at DESC, order_id DESC);
      CREATE INDEX idx_orders_region   ON orders (region_id, created_at DESC, order_id DESC);
      CREATE INDEX idx_orders_customer ON orders (customer_id, created_at DESC, order_id DESC);
      -- "Contains" search on the customer name: a normal index can't do that, a trigram index can.
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      CREATE INDEX idx_orders_customer_search ON orders USING gin (customer_name gin_trgm_ops);
      -- Sending the same order twice by accident creates it once.
      CREATE UNIQUE INDEX uq_orders_idempotency ON orders (idempotency_key) WHERE idempotency_key IS NOT NULL;

      CREATE TABLE order_lines (
        order_id         TEXT NOT NULL REFERENCES orders ON DELETE CASCADE,
        line_no          INT  NOT NULL CHECK (line_no > 0),
        sku              TEXT NOT NULL,
        product_name     TEXT NOT NULL,
        quantity         INT  NOT NULL CHECK (quantity > 0),
        unit_price_cents INT  NOT NULL CHECK (unit_price_cents >= 0),
        allocated_qty    INT  NOT NULL DEFAULT 0,
        shipped_qty      INT  NOT NULL DEFAULT 0,
        PRIMARY KEY (order_id, line_no),
        CHECK (shipped_qty <= allocated_qty AND allocated_qty <= quantity)
      );
      -- "Orders with this product". Unique: a product appears once per order.
      CREATE UNIQUE INDEX uq_order_lines_sku ON order_lines (sku, order_id);

      CREATE TABLE reservations (
        order_id      TEXT NOT NULL,              -- no foreign key: the order may live in another shard
        line_no       INT  NOT NULL,
        storage_id    TEXT NOT NULL REFERENCES storages,
        allocation_id UUID NOT NULL,
        sku           TEXT NOT NULL,
        quantity      INT  NOT NULL CHECK (quantity > 0),
        status        TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'shipped')),
        PRIMARY KEY (order_id, line_no, storage_id, allocation_id)
      );
      CREATE INDEX idx_reservations_held ON reservations (storage_id, sku) WHERE status = 'held';

      CREATE SEQUENCE shipment_seq START 1001;
      CREATE TABLE shipments (
        shipment_id   TEXT PRIMARY KEY,
        order_id      TEXT NOT NULL,
        storage_id    TEXT NOT NULL REFERENCES storages,
        allocation_id UUID NOT NULL,
        units         INT  NOT NULL CHECK (units > 0),
        status        TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'packed', 'shipped')),
        created_at    TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
        shipped_at    TIMESTAMPTZ(3)
      );
      CREATE INDEX idx_shipments_newest  ON shipments (created_at DESC, shipment_id DESC);
      CREATE INDEX idx_shipments_status  ON shipments (status, created_at DESC, shipment_id DESC);
      CREATE INDEX idx_shipments_order   ON shipments (order_id);
      CREATE INDEX idx_shipments_storage ON shipments (storage_id, created_at DESC, shipment_id DESC);

      CREATE TABLE stock_movements (
        movement_id    BIGSERIAL PRIMARY KEY,
        storage_id     TEXT NOT NULL,
        sku            TEXT NOT NULL,
        reason         TEXT NOT NULL CHECK (reason IN ('receive', 'remove', 'count', 'reserve', 'release', 'ship')),
        delta_on_hand  INT  NOT NULL DEFAULT 0,
        delta_reserved INT  NOT NULL DEFAULT 0,
        ref            TEXT,
        note           TEXT,
        created_at     TIMESTAMPTZ(3) NOT NULL DEFAULT now()
      );
      -- INCLUDE keeps the needed columns in the index, so the dashboard rarely opens the table.
      CREATE INDEX idx_movements_time ON stock_movements (created_at DESC) INCLUDE (reason, sku, delta_on_hand);

      CREATE TABLE order_sagas (
        saga_id     UUID PRIMARY KEY,
        order_id    TEXT NOT NULL,
        kind        TEXT NOT NULL CHECK (kind IN ('allocate', 'undo', 'ship', 'release', 'cancel')),
        attempts    INT  NOT NULL DEFAULT 0,
        next_run_at TIMESTAMPTZ NOT NULL,
        last_error  TEXT,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_sagas_due ON order_sagas (next_run_at);              -- the worker's to-do list

      CREATE TABLE saga_participants (
        saga_id    UUID PRIMARY KEY,
        outcome    TEXT NOT NULL CHECK (outcome IN ('reserved', 'cancelled')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    for (const [name, sql] of Object.entries(REPORT_VIEWS)) await q.query(`CREATE VIEW ${name} AS ${sql}`);
  }

  async down(q: QueryRunner): Promise<void> {
    for (const name of Object.keys(REPORT_VIEWS)) await q.query(`DROP VIEW ${name}`);
    await q.query(`
      DROP TABLE saga_participants, order_sagas, stock_movements, shipments, reservations, order_lines, orders, inventory, storages;
      DROP SEQUENCE order_seq, shipment_seq;`);
  }
}
