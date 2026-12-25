import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ConflictError, InvalidInputError, NotFoundError } from '../common/errors';
import { CODE_MAX } from '../common/validation';
import { DatabaseService } from '../database/database.service';
import { InventoryItem, Shipment, Storage } from '../database/entities';
import { ShardRouter } from '../database/shard-router';
import { CreateStorageDto, UpdateStorageDto } from './storage.dto';

@Injectable()
export class StorageService {
  constructor(private readonly databases: DatabaseService, private readonly router: ShardRouter) {}

  async list() {
    const { results, unavailable } = await this.databases.readAll(async (em, shardId) => {
      const rows = await em.createQueryBuilder(Storage, 's')
        .leftJoin(InventoryItem, 'i', 'i.storageId = s.storageId')
        .select(['s.storage_id AS "storageId"', 's.region_id AS "regionId"', 's.name AS "name"',
          's.capacity_units AS "capacityUnits"', 's.pick_priority AS "pickPriority"', 's.version AS "version"'])
        .addSelect('COALESCE(SUM(i.on_hand), 0)::int', 'usedUnits')
        .addSelect('COUNT(i.sku) FILTER (WHERE i.on_hand > 0)::int', 'skuCount')
        .groupBy('s.storage_id')
        .getRawMany<StorageView>();
      return rows.map(r => ({ ...r, shardId }));
    });
    const items = results.flatMap(r => r.value)
      .sort((a, b) => a.regionId.localeCompare(b.regionId) || a.pickPriority - b.pickPriority || a.storageId.localeCompare(b.storageId));
    return { items, unavailableShards: unavailable };
  }

  async create(dto: CreateStorageDto) {
    const shardId = await this.router.shardOfRegion(dto.regionId);
    const storageId = dto.code.startsWith(`${dto.regionId}-`) ? dto.code : `${dto.regionId}-${dto.code}`;
    // Every other request accepts ids of at most 24 characters.
    if (storageId.length > CODE_MAX) throw new InvalidInputError(`Storage code can have at most ${CODE_MAX - 4} characters.`);
    await this.databases.write(shardId, em => em.insert(Storage, {
      storageId, regionId: dto.regionId, name: dto.name, capacityUnits: dto.capacityUnits, pickPriority: dto.pickPriority,
    }));
    return { storageId, shardId };
  }

  async update(storageId: string, dto: UpdateStorageDto) {
    await this.databases.write(await this.router.shardOfId(storageId), async em => {
      const storage = await StorageService.lock(em, storageId);
      if (dto.version !== undefined && dto.version !== storage.version) {
        throw new ConflictError('Someone else changed this storage. Reload and try again.', 'CHANGED_MEANWHILE');
      }
      Object.assign(storage, { name: dto.name, capacityUnits: dto.capacityUnits, pickPriority: dto.pickPriority });
      const used = await StorageService.usedUnits(em, storageId);
      if (dto.capacityUnits < used) throw new ConflictError(`${storageId} already holds ${used} units; capacity cannot go below that.`);
      await em.save(storage);
    });
    return { storageId };
  }

  async remove(storageId: string): Promise<void> {
    await this.databases.write(await this.router.shardOfId(storageId), async em => {
      await StorageService.lock(em, storageId);
      if (await StorageService.usedUnits(em, storageId) > 0) throw new ConflictError(`${storageId} still holds stock. Remove the stock first.`);
      if (await em.existsBy(Shipment, { storageId })) throw new ConflictError(`${storageId} has shipments, so it is kept for history.`);
      await em.delete(InventoryItem, { storageId });
      await em.delete(Storage, { storageId });
    });
  }

  /**
   * Anyone else changing this storage waits until we finish.
   *
   * "No key" matters: a new reservation only points at the storage (foreign
   * key), and this lock lets that through. With a full FOR UPDATE, a delivery
   * (storage first, then stock) and an order (stock first, then storage) would
   * each hold what the other one needs: a deadlock.
   */
  static async lock(em: EntityManager, storageId: string): Promise<Storage> {
    const storage = await em.findOne(Storage, { where: { storageId }, lock: { mode: 'for_no_key_update' } });
    if (!storage) throw new NotFoundError(`Storage ${storageId}`);
    return storage;
  }

  static async usedUnits(em: EntityManager, storageId: string): Promise<number> {
    return Number((await em.sum(InventoryItem, 'onHand', { storageId })) ?? 0);
  }
}

export interface StorageView {
  storageId: string; regionId: string; name: string; capacityUnits: number; pickPriority: number;
  version: number; usedUnits: number; skuCount: number;
}
