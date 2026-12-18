import { Injectable } from '@nestjs/common';

export interface StockHealthInput {
  sku: string; name: string; reorderPoint: number;
  onHand: number; reserved: number; openDemand: number; openOrders: number; shipped14d: number;
}
export interface StockHealthRow extends StockHealthInput {
  available: number;
  /** available - openDemand. Below zero: we promised more than we have. */
  net: number;
  daysOfCover: number | null;
  status: 'short' | 'reorder' | 'ok';
  suggested: number;
}

const ORDER = { short: 0, reorder: 1, ok: 2 };

/** Judges each product: enough stock, time to reorder, or already short. */
@Injectable()
export class StockHealth {
  evaluate(products: StockHealthInput[]): StockHealthRow[] {
    return products.map(p => this.evaluateOne(p))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.net - b.net || a.sku.localeCompare(b.sku));
  }

  private evaluateOne(p: StockHealthInput): StockHealthRow {
    const available = p.onHand - p.reserved;
    const net = available - p.openDemand;
    const perDay = p.shipped14d / 14;
    const status = net < 0 ? 'short' : net <= p.reorderPoint ? 'reorder' : 'ok';
    return {
      ...p, available, net, status,
      daysOfCover: perDay > 0 ? Math.round((available / perDay) * 10) / 10 : null,
      // Enough for all open orders, plus twice the reorder point.
      suggested: status === 'ok' ? 0 : Math.max(0, 2 * p.reorderPoint + p.openDemand - available),
    };
  }
}
