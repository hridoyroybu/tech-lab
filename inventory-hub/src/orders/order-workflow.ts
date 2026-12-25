import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { DatabaseService } from '../database/database.service';
import { OrderSaga, type SagaKind } from '../database/entities';
import { ShardRouter } from '../database/shard-router';
import { AllocationPlanner } from '../stock/allocation-planner';
import { StockKeeper } from '../stock/stock-keeper';
import { OrderRepository } from './order.repository';
import { OrderService } from './order.service';
import { SagaRunner, type Step } from './saga-runner';

/** An unfinished part in other shards, or null when one transaction was enough. */
type Pending = { sagaId: string } | null;

/**
 * The buttons on an order: allocate, ship, release, cancel.
 *
 * The first step always runs in the order's own shard. If all stock is there
 * the order is finished in that one transaction. Only when another shard is
 * needed does a saga take over.
 */
@Injectable()
export class OrderWorkflow {
  constructor(
    private readonly databases: DatabaseService,
    private readonly router: ShardRouter,
    private readonly orders: OrderService,
    private readonly keeper: StockKeeper,
    private readonly planner: AllocationPlanner,
    private readonly sagas: SagaRunner,
  ) {}

  allocate(orderId: string) {
    return this.perform(orderId, async (em, home, steps) => {
      const order = await OrderRepository.lock(em, orderId);
      order.assertCan('allocate');
      const allocationId = randomUUID();
      const picks = await this.keeper.reserve(em, { orderId, allocationId, regionId: order.regionId }, order.lines);
      const units = picks.reduce((n, p) => n + p.quantity, 0);
      steps.push({ shardId: home, text: `Reserved ${units} of ${order.units} unit(s)` });

      if (!this.planner.missing(order.lines, picks).length) {
        order.markAllocated(allocationId, []);
        await em.save(order);
        return null;
      }
      order.markProcessing();
      await em.save(order);
      return this.startSaga(em, orderId, 'allocate', allocationId);
    });
  }

  ship(orderId: string) { return this.finishOrder(orderId, 'ship'); }
  release(orderId: string) { return this.finishOrder(orderId, 'release'); }
  cancel(orderId: string) { return this.finishOrder(orderId, 'cancel'); }

  private finishOrder(orderId: string, kind: 'ship' | 'release' | 'cancel') {
    return this.perform(orderId, async (em, home, steps) => {
      const order = await OrderRepository.lock(em, orderId);
      order.assertCan(kind);
      if (order.allocationId) {
        const lines = kind === 'ship'
          ? await this.keeper.ship(em, orderId, order.allocationId)
          : await this.keeper.release(em, orderId, order.allocationId);
        const units = lines.reduce((n, l) => n + l.quantity, 0);
        steps.push({ shardId: home, text: kind === 'ship' ? `Shipped ${units} unit(s)` : `Gave back ${units} unit(s)` });
      }
      if (order.remoteShards.length) {
        order.markProcessing();
        await em.save(order);
        return this.startSaga(em, orderId, kind, randomUUID());
      }
      if (kind === 'ship') order.markShipped();
      else if (kind === 'release') order.markReleased();
      else order.markCancelled();
      await em.save(order);
      return null;
    });
  }

  private async perform(orderId: string, firstStep: (em: EntityManager, home: number, steps: Step[]) => Promise<Pending>) {
    const home = await this.router.shardOfId(orderId);
    const steps: Step[] = [];
    const pending = await this.databases.write(home, em => firstStep(em, home, steps));
    let finished = true;
    if (pending) {
      const result = await this.sagas.run(home, pending.sagaId);
      finished = result.finished;
      steps.push(...result.steps);
    }
    return { finished, steps, order: await this.orders.get(orderId) };
  }

  private async startSaga(em: EntityManager, orderId: string, kind: SagaKind, sagaId: string): Promise<Pending> {
    await em.insert(OrderSaga, { sagaId, orderId, kind, nextRunAt: SagaRunner.lease() });
    return { sagaId };
  }
}
