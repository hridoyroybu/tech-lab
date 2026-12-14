import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

export type NfStep = 'unnorm' | 'nf1' | 'nf2' | 'nf3';
export type ColHighlight = 'pk' | 'fk' | 'violation' | 'transitive' | 'ok';

export interface ColDef {
  key: string;
  label: string;
  highlight: ColHighlight;
}

export interface TableDef {
  name: string;
  subtitle?: string;
  cols: ColDef[];
  rows: Record<string, string>[];
}

export interface StepDef {
  id: NfStep;
  label: string;
  badge: string;
  problem?: string;
  fix: string;
  tables: TableDef[];
}

@Component({
  selector: 'app-normalization',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './normalization.component.html',
  styleUrl: './normalization.component.scss',
})
export class NormalizationComponent {
  activeStep: NfStep = 'unnorm';

  readonly steps: StepDef[] = [
    // ── Unnormalized ─────────────────────────────────────────
    {
      id: 'unnorm',
      label: 'Unnormalized',
      badge: '0NF',
      problem: 'Multi-valued columns store comma-separated lists. You cannot query a single product, index it, or enforce a foreign key on it.',
      fix: 'Starting point — one flat table holds everything. Customer data, order data, and product data are all mixed together with repeating groups.',
      tables: [
        {
          name: 'orders_raw',
          subtitle: 'One flat table — everything mixed together',
          cols: [
            { key: 'order_id',    label: 'order_id',    highlight: 'pk' },
            { key: 'cust_name',   label: 'cust_name',   highlight: 'ok' },
            { key: 'cust_email',  label: 'cust_email',  highlight: 'ok' },
            { key: 'cust_city',   label: 'cust_city',   highlight: 'ok' },
            { key: 'products',    label: 'products ⚠',  highlight: 'violation' },
            { key: 'quantities',  label: 'quantities ⚠',highlight: 'violation' },
            { key: 'prices',      label: 'prices ⚠',    highlight: 'violation' },
          ],
          rows: [
            { order_id: 'O1', cust_name: 'Alice Chen', cust_email: 'alice@lab.dev', cust_city: 'London', products: 'Laptop, Mouse', quantities: '1, 2', prices: '999, 25' },
            { order_id: 'O2', cust_name: 'Bob Kim',   cust_email: 'bob@lab.dev',   cust_city: 'Paris',  products: 'Keyboard',      quantities: '1',    prices: '75' },
            { order_id: 'O3', cust_name: 'Alice Chen', cust_email: 'alice@lab.dev', cust_city: 'London', products: 'Laptop',         quantities: '1',    prices: '999' },
          ],
        },
      ],
    },

    // ── 1NF ──────────────────────────────────────────────────
    {
      id: 'nf1',
      label: '1st Normal Form',
      badge: '1NF',
      problem: 'Partial dependencies. The key is now (order_id, product_id), but the customer columns depend only on order_id, and prod_name / unit_price depend only on product_id: half of the key each. That is why they repeat: Alice\'s city is stored on 3 rows, the Laptop price on 2. Change one copy and forget another, and the data disagrees with itself.',
      fix: 'Make every cell atomic — one value only. Expand multi-valued columns into separate rows. Primary key is now the composite (order_id, product_id).',
      tables: [
        {
          name: 'orders_1nf',
          subtitle: 'PK: (order_id, product_id) — atomic values, but lots of repetition',
          cols: [
            { key: 'order_id',    label: 'order_id',     highlight: 'pk' },
            { key: 'product_id',  label: 'product_id',   highlight: 'pk' },
            { key: 'cust_name',   label: 'cust_name ⚠',  highlight: 'violation' },
            { key: 'cust_email',  label: 'cust_email ⚠', highlight: 'violation' },
            { key: 'cust_city',   label: 'cust_city ⚠',  highlight: 'violation' },
            { key: 'prod_name',   label: 'prod_name ⚠',  highlight: 'violation' },
            { key: 'unit_price',  label: 'unit_price ⚠', highlight: 'violation' },
            { key: 'qty',         label: 'qty',           highlight: 'ok' },
          ],
          rows: [
            { order_id: 'O1', product_id: 'P1', cust_name: 'Alice Chen', cust_email: 'alice@lab.dev', cust_city: 'London', prod_name: 'Laptop',   unit_price: '999', qty: '1' },
            { order_id: 'O1', product_id: 'P2', cust_name: 'Alice Chen', cust_email: 'alice@lab.dev', cust_city: 'London', prod_name: 'Mouse',    unit_price: '25',  qty: '2' },
            { order_id: 'O2', product_id: 'P3', cust_name: 'Bob Kim',   cust_email: 'bob@lab.dev',   cust_city: 'Paris',  prod_name: 'Keyboard', unit_price: '75',  qty: '1' },
            { order_id: 'O3', product_id: 'P1', cust_name: 'Alice Chen', cust_email: 'alice@lab.dev', cust_city: 'London', prod_name: 'Laptop',   unit_price: '999', qty: '1' },
          ],
        },
      ],
    },

    // ── 2NF ──────────────────────────────────────────────────
    {
      id: 'nf2',
      label: '2nd Normal Form',
      badge: '2NF',
      problem: 'A transitive dependency is left in orders. cust_name and cust_city depend on cust_email, and cust_email depends on order_id (order_id → cust_email → cust_city). So Alice\'s details are still copied onto every order she places (O1 and O3). If she moves, every one of her orders must be updated.',
      fix: 'Remove partial dependencies: every non-key column must depend on the whole key. Product details move to products (keyed by product_id), order details move to orders (keyed by order_id), and order_items keeps only what needs both halves of the key: qty.',
      tables: [
        {
          name: 'products',
          subtitle: 'PK: product_id',
          cols: [
            { key: 'product_id', label: 'product_id', highlight: 'pk' },
            { key: 'prod_name',  label: 'prod_name',  highlight: 'ok' },
            { key: 'unit_price', label: 'unit_price', highlight: 'ok' },
          ],
          rows: [
            { product_id: 'P1', prod_name: 'Laptop',   unit_price: '999' },
            { product_id: 'P2', prod_name: 'Mouse',    unit_price: '25' },
            { product_id: 'P3', prod_name: 'Keyboard', unit_price: '75' },
          ],
        },
        {
          name: 'orders',
          subtitle: 'PK: order_id — but customer details still repeat per order',
          cols: [
            { key: 'order_id',   label: 'order_id',     highlight: 'pk' },
            { key: 'cust_email', label: 'cust_email',   highlight: 'ok' },
            { key: 'cust_name',  label: 'cust_name ⚠',  highlight: 'transitive' },
            { key: 'cust_city',  label: 'cust_city ⚠',  highlight: 'transitive' },
          ],
          rows: [
            { order_id: 'O1', cust_email: 'alice@lab.dev', cust_name: 'Alice Chen', cust_city: 'London' },
            { order_id: 'O2', cust_email: 'bob@lab.dev',   cust_name: 'Bob Kim',    cust_city: 'Paris' },
            { order_id: 'O3', cust_email: 'alice@lab.dev', cust_name: 'Alice Chen', cust_city: 'London' },
          ],
        },
        {
          name: 'order_items',
          subtitle: 'PK: (order_id, product_id)',
          cols: [
            { key: 'order_id',   label: 'order_id',   highlight: 'fk' },
            { key: 'product_id', label: 'product_id', highlight: 'fk' },
            { key: 'qty',        label: 'qty',        highlight: 'ok' },
          ],
          rows: [
            { order_id: 'O1', product_id: 'P1', qty: '1' },
            { order_id: 'O1', product_id: 'P2', qty: '2' },
            { order_id: 'O2', product_id: 'P3', qty: '1' },
            { order_id: 'O3', product_id: 'P1', qty: '1' },
          ],
        },
      ],
    },

    // ── 3NF ──────────────────────────────────────────────────
    {
      id: 'nf3',
      label: '3rd Normal Form',
      badge: '3NF',
      fix: 'Remove transitive dependencies: a non-key column must depend on the key directly, not through another column. Customer details move into their own customers table (one row per customer) and orders keeps only customer_id. Alice\'s city is now stored exactly once. Using a surrogate key (customer_id) instead of the email is a practical choice, not a 3NF rule: it lets a customer change their email without touching any order.',
      tables: [
        {
          name: 'customers',
          subtitle: 'PK: customer_id — no transitive deps',
          cols: [
            { key: 'customer_id', label: 'customer_id', highlight: 'pk' },
            { key: 'cust_name',   label: 'cust_name',   highlight: 'ok' },
            { key: 'cust_email',  label: 'cust_email',  highlight: 'ok' },
            { key: 'cust_city',   label: 'cust_city',   highlight: 'ok' },
          ],
          rows: [
            { customer_id: 'C1', cust_name: 'Alice Chen', cust_email: 'alice@lab.dev', cust_city: 'London' },
            { customer_id: 'C2', cust_name: 'Bob Kim',    cust_email: 'bob@lab.dev',   cust_city: 'Paris' },
          ],
        },
        {
          name: 'products',
          subtitle: 'PK: product_id',
          cols: [
            { key: 'product_id', label: 'product_id', highlight: 'pk' },
            { key: 'prod_name',  label: 'prod_name',  highlight: 'ok' },
            { key: 'unit_price', label: 'unit_price', highlight: 'ok' },
          ],
          rows: [
            { product_id: 'P1', prod_name: 'Laptop',   unit_price: '999' },
            { product_id: 'P2', prod_name: 'Mouse',    unit_price: '25' },
            { product_id: 'P3', prod_name: 'Keyboard', unit_price: '75' },
          ],
        },
        {
          name: 'orders',
          subtitle: 'PK: order_id',
          cols: [
            { key: 'order_id',    label: 'order_id',   highlight: 'pk' },
            { key: 'customer_id', label: 'customer_id', highlight: 'fk' },
            { key: 'order_date',  label: 'order_date', highlight: 'ok' },
          ],
          rows: [
            { order_id: 'O1', customer_id: 'C1', order_date: '2025-01-10' },
            { order_id: 'O2', customer_id: 'C2', order_date: '2025-01-11' },
            { order_id: 'O3', customer_id: 'C1', order_date: '2025-01-15' },
          ],
        },
        {
          name: 'order_items',
          subtitle: 'PK: (order_id, product_id)',
          cols: [
            { key: 'order_id',   label: 'order_id',   highlight: 'fk' },
            { key: 'product_id', label: 'product_id', highlight: 'fk' },
            { key: 'qty',        label: 'qty',        highlight: 'ok' },
          ],
          rows: [
            { order_id: 'O1', product_id: 'P1', qty: '1' },
            { order_id: 'O1', product_id: 'P2', qty: '2' },
            { order_id: 'O2', product_id: 'P3', qty: '1' },
            { order_id: 'O3', product_id: 'P1', qty: '1' },
          ],
        },
      ],
    },
  ];

  // ── Code snippets ────────────────────────────────────────────
  readonly finalSchemaSql = `-- 3NF final schema
CREATE TABLE customers (
  customer_id SERIAL PRIMARY KEY,
  cust_name   VARCHAR(100) NOT NULL,
  cust_email  VARCHAR(255) UNIQUE NOT NULL,
  cust_city   VARCHAR(100)
);

CREATE TABLE products (
  product_id  SERIAL PRIMARY KEY,
  prod_name   VARCHAR(100) NOT NULL,
  unit_price  DECIMAL(10, 2) NOT NULL
);

CREATE TABLE orders (
  order_id    SERIAL PRIMARY KEY,
  customer_id INT REFERENCES customers(customer_id),
  order_date  DATE DEFAULT CURRENT_DATE
);

CREATE TABLE order_items (
  order_id    INT REFERENCES orders(order_id),
  product_id  INT REFERENCES products(product_id),
  qty         INT NOT NULL CHECK (qty > 0),
  PRIMARY KEY (order_id, product_id)
);`.trim();

  readonly denormExampleSql = `-- Intentional denormalization: cache a computed column
ALTER TABLE orders ADD COLUMN total_amount DECIMAL(10, 2);

-- Trade-off: must keep in sync on every insert/update to order_items
-- Win: avoid a SUM(qty * unit_price) JOIN on every order list page`.trim();

  get activeStepDef(): StepDef {
    return this.steps.find(s => s.id === this.activeStep)!;
  }

  get activeIndex(): number {
    return this.steps.findIndex(s => s.id === this.activeStep);
  }

  canPrev(): boolean { return this.activeIndex > 0; }
  canNext(): boolean { return this.activeIndex < this.steps.length - 1; }

  prev(): void {
    if (this.canPrev()) this.activeStep = this.steps[this.activeIndex - 1].id;
  }

  next(): void {
    if (this.canNext()) this.activeStep = this.steps[this.activeIndex + 1].id;
  }

  setStep(id: NfStep): void { this.activeStep = id; }
}
