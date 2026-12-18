import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CatalogInitial1765800000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE regions (
        region_id TEXT PRIMARY KEY CHECK (region_id ~ '^[A-Z]{3}$'),
        name      TEXT NOT NULL,
        shard_id  INT  NOT NULL CHECK (shard_id >= 0)
      );
      INSERT INTO regions VALUES
        ('DHK', 'Dhaka', 0), ('SYL', 'Sylhet', 0),
        ('CTG', 'Chattogram', 1), ('KHL', 'Khulna', 1);

      CREATE TABLE products (
        sku              TEXT PRIMARY KEY,
        name             TEXT NOT NULL,
        category         TEXT NOT NULL,
        unit_price_cents INT  NOT NULL CHECK (unit_price_cents >= 0),
        reorder_point    INT  NOT NULL CHECK (reorder_point >= 0),
        archived         BOOLEAN NOT NULL DEFAULT false,
        version          INT  NOT NULL DEFAULT 1
      );

      CREATE SEQUENCE customer_seq START 1001;
      CREATE TABLE customers (
        customer_id TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        email       TEXT NOT NULL UNIQUE,
        segment     TEXT NOT NULL CHECK (segment IN ('consumer', 'business', 'enterprise')),
        city        TEXT NOT NULL,
        version     INT  NOT NULL DEFAULT 1
      );
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      CREATE INDEX idx_customers_name_search ON customers USING gin (name gin_trgm_ops);

      CREATE TABLE import_jobs (
        job_id      SERIAL PRIMARY KEY,
        order_count INT  NOT NULL,
        status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
        progress    INT  NOT NULL DEFAULT 0,
        message     TEXT NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
        finished_at TIMESTAMPTZ(3)
      );
      -- At most one import can be waiting or running.
      CREATE UNIQUE INDEX one_active_import ON import_jobs ((true)) WHERE status IN ('queued', 'running');

      CREATE TABLE gateway_nonces (request_id TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL);
      CREATE INDEX idx_gateway_nonces_expiry ON gateway_nonces (expires_at);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE gateway_nonces, import_jobs, customers, products, regions; DROP SEQUENCE customer_seq;');
  }
}
