import { Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { InventoryItem, Reservation, Shipment, StockMovement, Storage, type MovementReason } from '../database/entities';
import { AllocationPlanner, type Need, type Pick } from './allocation-planner';

export interface AllocationRef { orderId: string; regionId: string; allocationId: string }
export interface KeptLine { storageId: string; sku: string; quantity: number }

/**
 * Reserves, gives back and ships stock inside ONE shard, always within a
 * transaction the caller opened. It knows nothing about other shards; the
 * order workflow combines several of these steps when needed.
 */
@Injectable()
export class StockKeeper {
  constructor(private readonly planner: AllocationPlanner) {}

  /** Reserves as much of the needs as this shard has. Returns what was reserved. */
  async reserve(em: EntityManager, ref: AllocationRef, needs: Need[]): Promise<Pick[]> {
    const items = await this.lockItems(em, { sku: In(needs.map(n => n.sku)) });
    const storages = new Map((await em.find(Storage)).map(s => [s.storageId, s]));
    const picks = this.planner.plan(needs, items, storages, ref.regionId);
    if (!picks.length) return [];

    const byKey = new Map(items.map(i => [key(i), i]));
    for (const pick of picks) byKey.get(key(pick))!.reserve(pick.quantity);
    await em.save(InventoryItem, unique(picks.map(p => byKey.get(key(p))!)));

    await em.insert(Reservation, picks.map(p => ({
      orderId: ref.orderId, allocationId: ref.allocationId,
      lineNo: p.lineNo, storageId: p.storageId, sku: p.sku, quantity: p.quantity,
    })));
    for (const storageId of new Set(picks.map(p => p.storageId))) {
      const [{ id }] = await em.query(`SELECT nextval('shipment_seq') AS id`) as { id: string }[];
      await em.insert(Shipment, {
        shipmentId: `${storages.get(storageId)!.regionId}-SHP-${id}`,
        orderId: ref.orderId, allocationId: ref.allocationId, storageId,
        units: picks.filter(p => p.storageId === storageId).reduce((n, p) => n + p.quantity, 0),
      });
    }
    await this.record(em, 'reserve', ref.orderId, picks, 0, 1);
    return picks;
  }

  /** Gives held units back. Safe to call twice: the second time there is nothing left to give back. */
  async release(em: EntityManager, orderId: string, allocationId: string): Promise<KeptLine[]> {
    const held = await this.lockHeld(em, orderId, allocationId);
    if (!held.length) return [];
    await this.changeItems(em, held, (item, units) => item.release(units));
    await em.remove(Reservation, held.map(r => ({ ...r })) as Reservation[]);
    await em.delete(Shipment, { orderId, allocationId });
    await this.record(em, 'release', orderId, held, 0, -1);
    return held;
  }

  /** Reserved units leave the building. Also safe to call twice. */
  async ship(em: EntityManager, orderId: string, allocationId: string): Promise<KeptLine[]> {
    const held = await this.lockHeld(em, orderId, allocationId);
    if (!held.length) return [];
    await this.changeItems(em, held, (item, units) => item.ship(units));
    await em.update(Reservation, { orderId, allocationId, status: 'held' }, { status: 'shipped' });
    await em.update(Shipment, { orderId, allocationId }, { status: 'shipped', shippedAt: new Date() });
    await this.record(em, 'ship', orderId, held, -1, -1);
    return held;
  }

  private lockHeld(em: EntityManager, orderId: string, allocationId: string): Promise<Reservation[]> {
    return em.find(Reservation, {
      where: { orderId, allocationId, status: 'held' },
      order: { sku: 'ASC', storageId: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /**
   * Locks the stock rows, always in the same order (SKU, then storage). Two
   * orders wanting the same products then queue up instead of each holding a
   * row the other one needs (a deadlock).
   */
  private lockItems(em: EntityManager, where: object): Promise<InventoryItem[]> {
    return em.find(InventoryItem, { where, order: { sku: 'ASC', storageId: 'ASC' }, lock: { mode: 'pessimistic_write' } });
  }

  private async changeItems(em: EntityManager, lines: KeptLine[], change: (item: InventoryItem, units: number) => void): Promise<void> {
    const items = await this.lockItems(em, { sku: In(lines.map(l => l.sku)), storageId: In(lines.map(l => l.storageId)) });
    const byKey = new Map(items.map(i => [key(i), i]));
    for (const line of lines) change(byKey.get(key(line))!, line.quantity);
    await em.save(InventoryItem, unique(lines.map(l => byKey.get(key(l))!)));
  }

  private async record(em: EntityManager, reason: MovementReason, orderId: string, lines: KeptLine[], onHand: -1 | 0, reserved: -1 | 1) {
    await em.insert(StockMovement, lines.map(l => ({
      storageId: l.storageId, sku: l.sku, reason, ref: orderId,
      deltaOnHand: onHand * l.quantity || 0, deltaReserved: reserved * l.quantity,
    })));
  }
}

const key = (row: { storageId: string; sku: string }) => `${row.storageId}|${row.sku}`;
const unique = <T>(values: T[]): T[] => [...new Set(values)];
