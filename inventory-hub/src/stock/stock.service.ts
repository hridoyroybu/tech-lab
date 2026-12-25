import { Injectable } from '@nestjs/common';
import { ProductService } from '../catalog/product.service';
import { InvalidInputError } from '../common/errors';
import { DatabaseService } from '../database/database.service';
import { InventoryItem, StockMovement } from '../database/entities';
import { ShardRouter } from '../database/shard-router';
import { StorageService } from '../storages/storage.service';
import { MoveStockDto, StockQuery } from './stock.dto';

@Injectable()
export class StockService {
  constructor(
    private readonly databases: DatabaseService,
    private readonly router: ShardRouter,
    private readonly products: ProductService,
  ) {}

  async move(dto: MoveStockDto) {
    if (dto.mode !== 'count' && dto.quantity < 1) throw new InvalidInputError('Quantity must be at least 1.');
    const shardId = await this.router.shardOfId(dto.storageId);
    return this.products.whileActive(dto.sku, () => this.databases.write(shardId, async em => {
      // Locking the storage makes two deliveries wait for each other, so the capacity check stays right.
      const storage = await StorageService.lock(em, dto.storageId);
      const where = { storageId: dto.storageId, sku: dto.sku };
      await em.createQueryBuilder().insert().into(InventoryItem).values({ ...where, onHand: 0, reserved: 0 }).orIgnore().execute();
      const item = await em.findOneOrFail(InventoryItem, { where, lock: { mode: 'pessimistic_write' } });
      const usedBefore = await StorageService.usedUnits(em, dto.storageId);
      const before = item.onHand;
      const delta = item.move(dto.mode, dto.quantity);
      if (delta > 0) storage.assertFits(usedBefore + delta);
      if (delta !== 0) {
        await em.save(item);
        await em.insert(StockMovement, { ...where, reason: dto.mode, deltaOnHand: delta, note: dto.note ?? null });
      }
      return { ...where, before, onHand: item.onHand, reserved: item.reserved };
    }));
  }

  async list(query: StockQuery) {
    const { results, unavailable } = await this.databases.readAll(em => em.find(InventoryItem, {
      where: { ...(query.storageId && { storageId: query.storageId }), ...(query.sku && { sku: query.sku }) },
      order: { sku: 'ASC', storageId: 'ASC' },
      take: query.limit + 1,
    }), query.storageId ? [await this.router.shardOfId(query.storageId)] : undefined);
    const names = new Map((await this.products.all()).map(p => [p.sku, p]));
    const rows = results.flatMap(r => r.value).sort((a, b) => a.sku.localeCompare(b.sku) || a.storageId.localeCompare(b.storageId));
    return {
      unavailableShards: unavailable,
      more: rows.length > query.limit,
      items: rows.slice(0, query.limit).map(i => ({
        storageId: i.storageId, sku: i.sku, productName: names.get(i.sku)?.name ?? i.sku,
        onHand: i.onHand, reserved: i.reserved, available: i.available, reorderPoint: names.get(i.sku)?.reorderPoint ?? 0,
      })),
    };
  }

  async recentMovements() {
    const { results, unavailable } = await this.databases.readAll(async (em, shardId) =>
      (await em.find(StockMovement, { order: { createdAt: 'DESC' }, take: 40 })).map(m => ({ ...m, id: `${shardId}-${m.movementId}` })));
    const items = results.flatMap(r => r.value).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 40);
    return { items, unavailableShards: unavailable };
  }
}
