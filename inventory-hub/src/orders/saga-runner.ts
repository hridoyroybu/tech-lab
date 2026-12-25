import { Injectable } from '@nestjs/common';
import { LessThanOrEqual, type EntityManager } from 'typeorm';
import { isConnectionError } from '../common/errors';
import { DatabaseService } from '../database/database.service';
import { Order, OrderSaga, Reservation } from '../database/entities';
import { AllocationPlanner, type Need } from '../stock/allocation-planner';
import { StockKeeper } from '../stock/stock-keeper';
import { OrderRepository } from './order.repository';
import { SagaParticipants } from './saga-participant.service';

export interface Step { shardId: number; text: string }

/**
 * Finishes work that needs two databases.
 *
 * One transaction can't cover two databases, so the work is cut into small
 * steps, each a normal transaction in one shard (the "saga" pattern):
 *
 *   allocate: reserve at home → reserve the rest elsewhere → mark allocated
 *             not enough? → give everything back → mark backordered
 *   ship, release, cancel: do it at home → repeat elsewhere → mark finished
 *
 * The saga row is the notebook. If the program stops halfway, the worker finds
 * the row and continues.
 */
@Injectable()
export class SagaRunner {
  static readonly LEASE_MS = 30_000;
  private static readonly MAX_ALLOCATE_ATTEMPTS = 5;

  constructor(
    private readonly databases: DatabaseService,
    private readonly participants: SagaParticipants,
    private readonly keeper: StockKeeper,
    private readonly planner: AllocationPlanner,
  ) {}

  /** Returns the steps that were done. A shard that is down is not an error: the worker tries again later. */
  async run(home: number, sagaId: string): Promise<{ finished: boolean; steps: Step[] }> {
    const steps: Step[] = [];
    try {
      const saga = await this.load(home, sagaId);
      if (!saga) return { finished: true, steps };
      if (saga.kind === 'allocate') await this.allocate(home, saga, steps);
      else if (saga.kind === 'undo') await this.undo(home, saga, steps);
      else await this.repeatElsewhere(home, saga, steps);
      return { finished: true, steps };
    } catch (err) {
      if (!isConnectionError(err)) {
        await this.postpone(home, sagaId, err).catch(() => undefined);
        throw err;
      }
      await this.postpone(home, sagaId, err);
      return { finished: false, steps };
    }
  }

  /** For the worker: takes sagas whose lease ran out. SKIP LOCKED lets several workers share the list. */
  claimDue(home: number): Promise<string[]> {
    return this.databases.write(home, async em => {
      const due = await em.find(OrderSaga, {
        where: { nextRunAt: LessThanOrEqual(new Date()) },
        order: { nextRunAt: 'ASC' }, take: 20,
        lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
      });
      for (const saga of due) await em.update(OrderSaga, { sagaId: saga.sagaId }, { nextRunAt: SagaRunner.lease() });
      return due.map(s => s.sagaId);
    });
  }

  static lease(): Date { return new Date(Date.now() + SagaRunner.LEASE_MS); }

  private async allocate(home: number, saga: OrderSaga, steps: Step[]): Promise<void> {
    const { orderId, sagaId: allocationId } = saga;
    const { order, held } = await this.databases.write(home, async em => ({
      order: await OrderRepository.find(em, orderId),
      held: await em.find(Reservation, { where: { orderId, allocationId, status: 'held' } }),
    }));
    let missing: Need[] = this.planner.missing(order.lines, held);

    const helpers: number[] = [];
    try {
      for (const shardId of this.otherShards(home)) {
        if (!missing.length) break;
        const picks = await this.participants.reserve(shardId, { orderId, allocationId, regionId: order.regionId }, missing);
        const units = picks.reduce((n, p) => n + p.quantity, 0);
        steps.push({ shardId, text: units ? `Reserved ${units} more unit(s)` : 'No stock for the missing products' });
        if (units) helpers.push(shardId);
        missing = this.planner.missing(missing, picks);
      }
    } catch (err) {
      // Keep trying for a while, then stop blocking the order.
      if (!isConnectionError(err) || saga.attempts + 1 < SagaRunner.MAX_ALLOCATE_ATTEMPTS) throw err;
      steps.push({ shardId: home, text: 'The other shard did not answer several times; giving up' });
      missing = order.lines;
    }

    const success = missing.length === 0;
    const settled = await this.finish(home, saga, async (em, locked) => {
      if (success) locked.markAllocated(allocationId, helpers);
      else {
        await this.keeper.release(em, orderId, allocationId);
        locked.markBackordered();
      }
    }, success ? null : 'undo');
    if (!settled) return;

    if (success) {
      steps.push({ shardId: home, text: 'Order marked as allocated' });
    } else {
      steps.push({ shardId: home, text: 'Not enough stock: reservation given back, order is backordered' });
      await this.undo(home, saga, steps);
    }
  }

  /** Clears whatever the other shards may have reserved for an abandoned allocation. */
  private async undo(home: number, saga: OrderSaga, steps: Step[]): Promise<void> {
    for (const shardId of this.otherShards(home)) {
      await this.participants.undo(shardId, saga.orderId, saga.sagaId);
      steps.push({ shardId, text: 'Reservation given back' });
    }
    await this.databases.write(home, em => em.delete(OrderSaga, { sagaId: saga.sagaId }));
  }

  private async repeatElsewhere(home: number, saga: OrderSaga, steps: Step[]): Promise<void> {
    const order = await this.databases.write(home, em => OrderRepository.find(em, saga.orderId));
    for (const shardId of order.remoteShards) {
      const lines = saga.kind === 'ship'
        ? await this.participants.ship(shardId, order.orderId, order.allocationId!)
        : await this.participants.release(shardId, order.orderId, order.allocationId!);
      const units = lines.reduce((n, l) => n + l.quantity, 0);
      steps.push({ shardId, text: saga.kind === 'ship' ? `Shipped ${units} unit(s)` : `Gave back ${units} unit(s)` });
    }
    await this.finish(home, saga, async (_em, locked) => {
      if (saga.kind === 'ship') locked.markShipped();
      else if (saga.kind === 'release') locked.markReleased();
      else locked.markCancelled();
    }, null);
    steps.push({ shardId: home, text: `Order finished: ${saga.kind}` });
  }

  /**
   * Last step: change the order and close (or turn into "undo") the saga, in
   * one transaction. If another worker was faster the saga is gone: do nothing.
   */
  private finish(home: number, saga: OrderSaga, change: (em: EntityManager, order: Order) => Promise<void>, next: 'undo' | null): Promise<boolean> {
    return this.databases.write(home, async em => {
      const order = await OrderRepository.lock(em, saga.orderId);
      const current = await em.findOne(OrderSaga, { where: { sagaId: saga.sagaId }, lock: { mode: 'pessimistic_write' } });
      if (current?.kind !== saga.kind) return false;
      await change(em, order);
      await em.save(order);
      if (next) await em.update(OrderSaga, { sagaId: saga.sagaId }, { kind: next, attempts: 0, nextRunAt: SagaRunner.lease() });
      else await em.delete(OrderSaga, { sagaId: saga.sagaId });
      return true;
    });
  }

  private load(home: number, sagaId: string): Promise<OrderSaga | null> {
    return this.databases.write(home, em => em.findOneBy(OrderSaga, { sagaId }));
  }

  /** Waits longer after every failure: 2 s, 4 s, 8 s … at most a minute. */
  private async postpone(home: number, sagaId: string, err: unknown): Promise<void> {
    await this.databases.write(home, async em => {
      const saga = await em.findOneBy(OrderSaga, { sagaId });
      if (!saga) return;
      const attempts = saga.attempts + 1;
      await em.update(OrderSaga, { sagaId }, {
        attempts,
        lastError: err instanceof Error ? err.message.slice(0, 300) : String(err),
        nextRunAt: new Date(Date.now() + Math.min(2 ** attempts * 1000, 60_000)),
      });
    });
  }

  private otherShards(home: number): number[] { return this.databases.shardIds.filter(id => id !== home); }
}
