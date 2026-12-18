import type { EntityManager } from 'typeorm';
import { NotFoundError } from '../common/errors';
import { Order, OrderLine } from '../database/entities';

/** Loading an order with its lines, with or without a lock. */
export class OrderRepository {
  static async find(em: EntityManager, orderId: string): Promise<Order> {
    const order = await em.findOne(Order, { where: { orderId }, relations: { lines: true }, order: { lines: { lineNo: 'ASC' } } });
    if (!order) throw new NotFoundError(`Order ${orderId}`);
    return order;
  }

  /** Nobody else can change this order until our transaction ends. */
  static async lock(em: EntityManager, orderId: string): Promise<Order> {
    const order = await em.findOne(Order, { where: { orderId }, lock: { mode: 'pessimistic_write' } });
    if (!order) throw new NotFoundError(`Order ${orderId}`);
    order.lines = await em.find(OrderLine, { where: { orderId }, order: { lineNo: 'ASC' } });
    return order;
  }
}
