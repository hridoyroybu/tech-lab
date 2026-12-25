import { Injectable } from '@nestjs/common';
import type { InventoryItem, Storage } from '../database/entities';

export interface Need { lineNo: number; sku: string; quantity: number }
export interface Pick extends Need { storageId: string }

/**
 * Decides which storages fill an order: the order's own region first (shorter
 * delivery), then the lowest pick priority. It only calculates and never
 * touches a database, which makes it easy to understand and to test.
 */
@Injectable()
export class AllocationPlanner {
  plan(needs: Need[], items: InventoryItem[], storages: Map<string, Storage>, regionId: string): Pick[] {
    const picks: Pick[] = [];
    for (const need of needs) {
      let missing = need.quantity;
      const candidates = items
        .filter(i => i.sku === need.sku && i.available > 0)
        .sort((a, b) => this.rank(storages.get(a.storageId)!, storages.get(b.storageId)!, regionId));
      for (const item of candidates) {
        if (missing === 0) break;
        const quantity = Math.min(missing, item.available);
        picks.push({ lineNo: need.lineNo, sku: need.sku, storageId: item.storageId, quantity });
        missing -= quantity;
      }
    }
    return picks;
  }

  /** What is still needed after these picks. */
  missing(needs: Need[], picks: Pick[]): Need[] {
    return needs
      .map(n => ({ ...n, quantity: n.quantity - picks.filter(p => p.lineNo === n.lineNo).reduce((sum, p) => sum + p.quantity, 0) }))
      .filter(n => n.quantity > 0);
  }

  private rank(a: Storage, b: Storage, regionId: string): number {
    const own = (s: Storage) => (s.regionId === regionId ? 0 : 1);
    return own(a) - own(b) || a.pickPriority - b.pickPriority || a.storageId.localeCompare(b.storageId);
  }
}
