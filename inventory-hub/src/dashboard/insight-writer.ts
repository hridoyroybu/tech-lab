import { Injectable } from '@nestjs/common';
import type { Blocker } from './shortage-calculator';
import type { StockHealthRow } from './stock-health';

export interface Insight { severity: 'critical' | 'warning' | 'info' | 'good'; title: string; detail: string }
export interface StorageUsage {
  storageId: string; regionId: string; name: string; shardId: number; capacity: number;
  onHand: number; reserved: number; free: number; usedPct: number; stockValue: number;
}
interface Facts {
  openOrders: number; readyOrders: number; readyValue: number; stockValue: number;
  storages: StorageUsage[]; health: StockHealthRow[]; blockers: Blocker[];
}

/** Turns the numbers into a short to-do list in plain words, most urgent first. */
@Injectable()
export class InsightWriter {
  write(facts: Facts): Insight[] {
    const insights = [
      ...this.blockers(facts), ...this.reorder(facts), ...this.runningOut(facts),
      ...this.fullStorages(facts), ...this.readyToShip(facts), ...this.concentration(facts),
    ];
    if (!insights.some(i => i.severity === 'critical' || i.severity === 'warning')) {
      insights.unshift({
        severity: 'good', title: 'No shortages or stock alerts',
        detail: facts.openOrders ? `All ${facts.openOrders} open order(s) can be filled from current stock.` : 'There are no open orders waiting for stock.',
      });
    }
    return insights;
  }

  private blockers({ blockers }: Facts): Insight[] {
    return blockers.slice(0, 3).map(b => ({
      severity: 'critical',
      title: `${b.sku} blocks ${count(b.orders, 'order')} worth ${money(b.valueAtRisk)}`,
      detail: `Receive at least ${b.shortUnits} unit(s) of ${b.sku} to fill every waiting order for it.`,
    }));
  }

  private reorder({ health }: Facts): Insight[] {
    const rows = health.filter(h => h.status === 'reorder');
    if (!rows.length) return [];
    return [{
      severity: 'warning',
      title: `${count(rows.length, 'product')} at or below the reorder point`,
      detail: `${rows.slice(0, 4).map(h => `${h.sku} (order ${h.suggested})`).join(', ')}.`,
    }];
  }

  private runningOut({ health }: Facts): Insight[] {
    const rows = health.filter(h => h.daysOfCover !== null && h.daysOfCover < 7 && h.available > 0);
    if (!rows.length) return [];
    return [{
      severity: 'warning',
      title: `${count(rows.length, 'product')} will run out within a week at the current pace`,
      detail: `${rows.slice(0, 4).map(h => `${h.sku}: ${h.daysOfCover} days`).join(', ')}.`,
    }];
  }

  private fullStorages({ storages }: Facts): Insight[] {
    return storages.filter(s => s.usedPct >= 85).map(s => ({
      severity: s.usedPct >= 100 ? 'critical' : 'warning',
      title: `${s.storageId} is ${s.usedPct}% full`,
      detail: `${s.onHand} of ${s.capacity} units used. Receive into another storage or raise its capacity.`,
    }));
  }

  private readyToShip({ readyOrders, readyValue }: Facts): Insight[] {
    if (!readyOrders) return [];
    return [{ severity: 'info', title: `${count(readyOrders, 'order')} (${money(readyValue)}) ready to ship`, detail: 'Their stock is already reserved.' }];
  }

  private concentration({ storages, stockValue }: Facts): Insight[] {
    const top = [...storages].sort((a, b) => b.stockValue - a.stockValue)[0];
    const share = top && stockValue ? Math.round((top.stockValue / stockValue) * 100) : 0;
    if (!top || storages.length < 2 || share < 60) return [];
    return [{
      severity: 'info', title: `${share}% of the stock value is in ${top.storageId}`,
      detail: 'If that one storage has a problem, most orders stop. Consider spreading popular products.',
    }];
  }
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
