import type { Customer, OrderStatus, Priority, Product, Region, Segment } from '../database/entities';
import { Random } from './random';

const DAY = 86_400_000;
const HISTORY_DAYS = 180;

const CATEGORIES: Record<string, { code: string; items: string[]; price: [number, number] }> = {
  Electronics: { code: 'ELC', items: ['Headphones', 'Keyboard', 'Mouse', 'Webcam', 'Charger', 'Speaker', 'Power Bank', 'Monitor'], price: [900, 32_000] },
  Grocery: { code: 'GRO', items: ['Rice 5kg', 'Lentils 1kg', 'Mustard Oil 1L', 'Tea 400g', 'Sugar 1kg', 'Spice Box', 'Honey 500g'], price: [150, 1_900] },
  Home: { code: 'HOM', items: ['Desk Lamp', 'Bed Sheet', 'Curtain', 'Wall Clock', 'Storage Box', 'Table Fan', 'Cushion'], price: [400, 7_500] },
  Clothing: { code: 'CLO', items: ['Cotton Shirt', 'Panjabi', 'Jacket', 'Scarf', 'Jeans', 'T-Shirt', 'Socks Pack'], price: [300, 6_000] },
  Office: { code: 'OFF', items: ['Notebook', 'Pen Set', 'Stapler', 'File Cabinet', 'Whiteboard', 'Desk Organizer', 'Office Chair'], price: [120, 18_000] },
  Health: { code: 'HLT', items: ['First Aid Kit', 'Thermometer', 'Face Mask Box', 'Hand Sanitizer', 'Vitamin C', 'BP Monitor'], price: [200, 5_500] },
};
const STYLES = ['Classic', 'Pro', 'Lite', 'Plus', 'Eco', 'Max', 'Prime', 'Smart', 'Basic', 'Ultra'];
const FIRST = ['Arif', 'Nusrat', 'Tanvir', 'Farhana', 'Sajid', 'Mim', 'Rakib', 'Sadia', 'Imran', 'Tania', 'Hasan', 'Ruma', 'Jamal', 'Priya', 'Nabil', 'Shirin', 'Kamal', 'Laila', 'Omar', 'Zara'];
const LAST = ['Ahmed', 'Rahman', 'Islam', 'Khan', 'Hossain', 'Akter', 'Chowdhury', 'Das', 'Sarker', 'Begum', 'Karim', 'Mia', 'Roy', 'Haque', 'Siddique'];
const BUSINESS = ['Traders', 'Stores', 'Enterprise', 'Mart', 'Supplies', 'Retail', 'Agency', 'Brothers'];
const CITY: Record<string, string> = { DHK: 'Dhaka', SYL: 'Sylhet', CTG: 'Chattogram', KHL: 'Khulna' };
const STORAGE_KINDS = [['MAIN', 'Main Warehouse'], ['EAST', 'East Depot'], ['HUB', 'Delivery Hub']] as const;

export interface SampleStorage { storageId: string; regionId: string; shardId: number; name: string; pickPriority: number }
interface SampleLine { lineNo: number; sku: string; productName: string; quantity: number; unitPriceCents: number; storage: SampleStorage | null }
export interface SampleOrder {
  orderId: string; regionId: string; shardId: number; customer: Customer; status: OrderStatus; priority: Priority;
  createdAt: Date; finishedAt: Date; allocationId: string; lines: SampleLine[];
}
export interface SampleStock { storage: SampleStorage; sku: string; onHand: number; reserved: number; shipped: number }

/**
 * Makes up a believable company: products, customers, storages and half a year
 * of orders. It only creates objects; SampleImporter saves them.
 */
export class SampleGenerator {
  readonly products: Product[];
  readonly customers: Customer[];
  readonly storages: SampleStorage[];
  private readonly random: Random;
  private readonly used = new Map<string, SampleStock>();
  private readonly nextNumber = new Map<number, number>();

  constructor(private readonly orderCount: number, private readonly regions: Region[], private readonly now = new Date(), seed = 2026) {
    this.random = new Random(seed);
    const big = orderCount >= 100_000, medium = orderCount >= 20_000;
    this.products = this.makeProducts(big ? 500 : medium ? 300 : 120);
    this.customers = this.makeCustomers(big ? 5_000 : medium ? 2_000 : 500);
    this.storages = regions.flatMap(r => STORAGE_KINDS.map(([code, name], i) => ({
      storageId: `${r.regionId}-${code}`, regionId: r.regionId, shardId: r.shardId, name: `${r.name} ${name}`, pickPriority: i + 1,
    })));
  }

  /** Oldest first, one at a time, so 100,000 orders never sit in memory together. */
  *orders(): Generator<SampleOrder> {
    const historyMs = HISTORY_DAYS * DAY;
    // Only recent orders are still open; small samples use a longer window so there are enough of them.
    const openWindow = Math.max(10 * DAY, (historyMs * 120) / this.orderCount);
    for (let i = 0; i < this.orderCount; i++) {
      const age = historyMs * (1 - (i + this.random.next()) / this.orderCount);
      yield this.makeOrder(new Date(this.now.getTime() - age), this.pickStatus(age < openWindow));
    }
  }

  /** Call after orders(): what each storage must hold so that all those orders add up. */
  stock(): SampleStock[] {
    for (const [index, product] of this.products.entries()) {
      for (const region of this.regions) {
        const row = this.stockRow(this.storageFor(region.regionId, index), product.sku);
        const free = this.isScarce(index) ? this.random.int(0, 2) : this.random.int(0, product.reorderPoint);
        row.onHand = row.reserved + free;
      }
    }
    return [...this.used.values()];
  }

  /** The next free order number per shard. */
  lastOrderNumber(shardId: number): number { return (this.nextNumber.get(shardId) ?? 1001) - 1; }

  private makeOrder(createdAt: Date, status: OrderStatus): SampleOrder {
    const region = this.pickRegion();
    const number = this.nextNumber.get(region.shardId) ?? 1001;
    this.nextNumber.set(region.shardId, number + 1);

    const fulfilled = status === 'allocated' || status === 'shipped';
    const indexes = new Set<number>();
    for (let n = this.random.int(1, 4); n > 0; n--) indexes.add(this.pickPopular());
    if (status === 'backordered') indexes.add(this.random.int(0, Math.floor((this.products.length - 1) / 12)) * 12);

    const lines = [...indexes].map((index, i): SampleLine => {
      const product = this.products[index]!;
      const waiting = status === 'backordered' && this.isScarce(index);
      const quantity = waiting ? this.random.int(10, 25) : this.random.int(1, 6);
      let storage: SampleStorage | null = null;
      if (fulfilled) {
        // About one line in twelve comes from a storage in another region.
        const from = this.random.chance(0.08) ? this.random.pick(this.regions) : region;
        storage = this.storageFor(from.regionId, index);
        const row = this.stockRow(storage, product.sku);
        if (status === 'allocated') row.reserved += quantity; else row.shipped += quantity;
      }
      return { lineNo: i + 1, sku: product.sku, productName: product.name, quantity, unitPriceCents: product.unitPriceCents, storage };
    });

    return {
      orderId: `${region.regionId}-ORD-${number}`, regionId: region.regionId, shardId: region.shardId,
      customer: this.random.pick(this.customers), status, priority: this.pickPriority(), createdAt,
      finishedAt: new Date(Math.min(this.now.getTime(), createdAt.getTime() + this.random.int(4, 72) * 3_600_000)),
      allocationId: this.random.uuid(), lines,
    };
  }

  private makeProducts(count: number): Product[] {
    const categories = Object.entries(CATEGORIES);
    return Array.from({ length: count }, (_, i) => {
      const [category, c] = categories[i % categories.length]!;
      const round = Math.floor(i / categories.length);
      const item = c.items[round % c.items.length]!;
      const style = STYLES[Math.floor(round / c.items.length) % STYLES.length]!;
      const series = Math.floor(round / (c.items.length * STYLES.length));
      return {
        sku: `${c.code}-${String(round + 1).padStart(3, '0')}`, name: `${style} ${item}${series ? ` ${series + 1}` : ''}`, category,
        unitPriceCents: this.random.int(...c.price) * 5, reorderPoint: this.random.int(2, 12) * 10, archived: false, version: 1,
      };
    });
  }

  private makeCustomers(count: number): Customer[] {
    return Array.from({ length: count }, (_, i) => {
      const first = this.random.pick(FIRST), last = this.random.pick(LAST);
      const segment: Segment = this.random.chance(0.7) ? 'consumer' : this.random.chance(0.75) ? 'business' : 'enterprise';
      const name = segment === 'consumer' ? `${first} ${last}` : `${last} ${this.random.pick(BUSINESS)}`;
      return {
        customerId: `C-${1001 + i}`, name, email: `${first}.${last}.${1001 + i}@example.com`.toLowerCase(),
        segment, city: CITY[this.pickRegion().regionId] ?? 'Dhaka', version: 1,
      };
    });
  }

  private pickStatus(open: boolean): OrderStatus {
    const n = this.random.next();
    if (!open) return n < 0.04 ? 'cancelled' : 'shipped';
    return n < 0.25 ? 'pending' : n < 0.35 ? 'backordered' : n < 0.55 ? 'allocated' : n < 0.59 ? 'cancelled' : 'shipped';
  }

  /** Dhaka gets about 4 of 10 orders, the rest is shared: shards are never perfectly even in real life. */
  private pickRegion(): Region { return this.random.chance(0.25) ? this.regions[0]! : this.random.pick(this.regions); }
  private pickPriority(): Priority { const n = this.random.next(); return n < 0.8 ? 'standard' : n < 0.95 ? 'expedite' : 'vip'; }
  /** A few products sell a lot, most sell a little. */
  private pickPopular(): number { return Math.floor(this.random.next() ** 2 * this.products.length); }
  /** Every 12th product is nearly sold out, so there is something to fix on the dashboard. */
  private isScarce(index: number): boolean { return index % 12 === 0; }
  private storageFor(regionId: string, productIndex: number): SampleStorage {
    return this.storages.filter(s => s.regionId === regionId)[productIndex % STORAGE_KINDS.length]!;
  }

  private stockRow(storage: SampleStorage, sku: string): SampleStock {
    const key = `${storage.storageId}|${sku}`;
    let row = this.used.get(key);
    if (!row) this.used.set(key, row = { storage, sku, onHand: 0, reserved: 0, shipped: 0 });
    return row;
  }
}
