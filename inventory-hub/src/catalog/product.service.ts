import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { ConflictError, InvalidInputError, NotFoundError } from '../common/errors';
import { Money } from '../common/money';
import { DatabaseService } from '../database/database.service';
import { InventoryItem, Product } from '../database/entities';
import { CreateProductDto, UpdateProductDto } from './catalog.dto';

const PRODUCTS_KEY = 'products';

@Injectable()
export class ProductService {
  constructor(private readonly databases: DatabaseService, private readonly cache: CacheService) {}

  /** The whole product list is read constantly and changes rarely: ideal to cache. */
  all(): Promise<Product[]> {
    return this.cache.remember(PRODUCTS_KEY, 300, async () => (await this.products()).find({ order: { sku: 'ASC' } }));
  }

  async listWithStock(archived: boolean) {
    const [products, stock] = await Promise.all([this.all(), this.stockPerProduct()]);
    return {
      unavailableShards: stock.unavailable,
      items: products.filter(p => p.archived === archived).map(p => ({
        ...ProductService.view(p),
        onHand: stock.totals.get(p.sku)?.onHand ?? 0,
        reserved: stock.totals.get(p.sku)?.reserved ?? 0,
      })),
    };
  }

  /** Prices for a new order come straight from the database, never from the cache. */
  async requireActive(skus: string[]): Promise<Map<string, Product>> {
    const found = await (await this.products()).findBy({ sku: In(skus), archived: false });
    const bySku = new Map(found.map(p => [p.sku, p]));
    const missing = skus.filter(s => !bySku.has(s));
    if (missing.length) throw new InvalidInputError(`Unknown or archived product: ${missing.join(', ')}.`);
    return bySku;
  }

  async create(dto: CreateProductDto) {
    const products = await this.products();
    const product = products.create({ ...this.fields(dto), sku: dto.sku, archived: false });
    await products.insert(product);
    await this.cache.forget(PRODUCTS_KEY);
    return ProductService.view(product);
  }

  async update(sku: string, dto: UpdateProductDto) {
    return this.change(sku, 'for_no_key_update', product => {
      if (dto.version !== undefined && dto.version !== product.version) {
        throw new ConflictError('Someone else changed this product. Reload and try again.', 'CHANGED_MEANWHILE');
      }
      Object.assign(product, this.fields(dto));
    });
  }

  /** Products are archived, not deleted: old orders and the stock history still mention them. */
  async archive(sku: string): Promise<void> {
    await this.change(sku, 'pessimistic_write', async product => {
      const perShard = await this.databases.requireAll(em => em.sum(InventoryItem, 'onHand', { sku }));
      const left = perShard.reduce<number>((n, v) => n + Number(v ?? 0), 0);
      if (left > 0) throw new ConflictError(`${sku} still has ${left} unit(s) in stock. Remove them first.`);
      product.archived = true;
    });
  }

  restore(sku: string) {
    return this.change(sku, 'for_no_key_update', product => { product.archived = false; });
  }

  /**
   * Runs the work while nobody can archive this product. The stock is in
   * another database, where a foreign key can't protect it, so we hold a light
   * lock on the product instead: it stops archiving, but not other deliveries.
   */
  whileActive<T>(sku: string, work: () => Promise<T>): Promise<T> {
    return this.databases.writeCatalog(async em => {
      if (!await em.findOne(Product, { where: { sku, archived: false }, lock: { mode: 'for_key_share' } })) {
        throw new InvalidInputError(`Unknown or archived product: ${sku}.`);
      }
      return work();
    });
  }

  static view(p: Product) {
    return {
      sku: p.sku, name: p.name, category: p.category, unitPrice: Money.toDollars(p.unitPriceCents),
      reorderPoint: p.reorderPoint, archived: p.archived, version: p.version,
    };
  }

  private async stockPerProduct() {
    const { results, unavailable } = await this.databases.readAll(em => em.createQueryBuilder(InventoryItem, 'i')
      .select('i.sku', 'sku').addSelect('SUM(i.on_hand)', 'on_hand').addSelect('SUM(i.reserved)', 'reserved')
      .groupBy('i.sku').getRawMany<{ sku: string; on_hand: string; reserved: string }>());
    const totals = new Map<string, { onHand: number; reserved: number }>();
    for (const row of results.flatMap(r => r.value)) {
      const t = totals.get(row.sku) ?? { onHand: 0, reserved: 0 };
      totals.set(row.sku, { onHand: t.onHand + Number(row.on_hand), reserved: t.reserved + Number(row.reserved) });
    }
    return { totals, unavailable };
  }

  /** Locks the product before looking at it, so two admins saving at once can't overwrite each other. */
  private async change(sku: string, lock: 'for_no_key_update' | 'pessimistic_write', apply: (product: Product) => void | Promise<void>) {
    const saved = await this.databases.writeCatalog(async em => {
      const product = await em.findOne(Product, { where: { sku }, lock: { mode: lock } });
      if (!product) throw new NotFoundError(`Product ${sku}`);
      await apply(product);
      return em.save(product);
    });
    await this.cache.forget(PRODUCTS_KEY);
    return ProductService.view(saved);
  }

  private fields(dto: UpdateProductDto) {
    return { name: dto.name, category: dto.category, unitPriceCents: Money.toCents(dto.unitPrice), reorderPoint: dto.reorderPoint };
  }

  private async products() { return (await this.databases.catalog()).getRepository(Product); }
}
