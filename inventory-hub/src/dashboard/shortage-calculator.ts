import { Injectable } from '@nestjs/common';
import type { Priority } from '../database/entities';

/** One product on one order that has no stock reserved yet. */
export interface OpenLine {
  orderId: string; sku: string; need: number;
  priority: Priority; orderDate: string; customerName: string; orderValue: number;
}
export interface Blocker { sku: string; orders: number; shortUnits: number; valueAtRisk: number }
export interface OrderAtRisk {
  orderId: string; customerName: string; priority: Priority; value: number; blockedBy: string[]; shortUnits: number;
}

const RANK: Record<Priority, number> = { vip: 0, expedite: 1, standard: 2 };

/**
 * Finds the open orders that can't be filled. For each product it walks the
 * waiting line (VIP first, then oldest) and hands out the available units one
 * order at a time. Whoever is left without is "at risk".
 */
@Injectable()
export class ShortageCalculator {
  calculate(lines: OpenLine[], available: Map<string, number>): { blockers: Blocker[]; orders: OrderAtRisk[] } {
    const blockers = new Map<string, Blocker>();
    const orders = new Map<string, OrderAtRisk>();
    const left = new Map(available);
    const queue = [...lines].sort((a, b) =>
      RANK[a.priority] - RANK[b.priority] || a.orderDate.localeCompare(b.orderDate) || a.orderId.localeCompare(b.orderId));

    for (const line of queue) {
      const stock = left.get(line.sku) ?? 0;
      const short = Math.max(0, line.need - stock);
      left.set(line.sku, Math.max(0, stock - line.need));
      if (!short) continue;

      const blocker = blockers.get(line.sku) ?? { sku: line.sku, orders: 0, shortUnits: 0, valueAtRisk: 0 };
      blocker.orders += 1;
      blocker.shortUnits += short;
      blocker.valueAtRisk += line.orderValue;
      blockers.set(line.sku, blocker);

      const order = orders.get(line.orderId) ?? {
        orderId: line.orderId, customerName: line.customerName, priority: line.priority,
        value: line.orderValue, blockedBy: [], shortUnits: 0,
      };
      order.blockedBy.push(line.sku);
      order.shortUnits += short;
      orders.set(line.orderId, order);
    }
    return { blockers: [...blockers.values()].sort((a, b) => b.valueAtRisk - a.valueAtRisk), orders: [...orders.values()] };
  }
}
