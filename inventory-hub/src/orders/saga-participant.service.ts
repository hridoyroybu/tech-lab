import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { DatabaseService } from '../database/database.service';
import { Reservation, SagaParticipant } from '../database/entities';
import type { Need, Pick } from '../stock/allocation-planner';
import { StockKeeper, type AllocationRef } from '../stock/stock-keeper';

/**
 * What ANOTHER shard does for an order. Each step may arrive twice (a retry
 * after a lost answer) or late, so every step is safe to repeat: the
 * saga_participants row remembers what was already done.
 */
@Injectable()
export class SagaParticipants {
  constructor(private readonly databases: DatabaseService, private readonly keeper: StockKeeper) {}

  reserve(shardId: number, ref: AllocationRef, needs: Need[]): Promise<Pick[]> {
    return this.databases.write(shardId, async em => {
      const first = await this.remember(em, ref.allocationId, 'reserved');
      if (first) return this.keeper.reserve(em, ref, needs);
      // Seen before: either already reserved (return the same answer) or already undone (nothing).
      const { orderId, allocationId } = ref;
      return em.find(Reservation, { where: { orderId, allocationId, status: 'held' } });
    });
  }

  /** Also leaves a mark when nothing was reserved yet, so a late "reserve" can't sneak in afterwards. */
  undo(shardId: number, orderId: string, allocationId: string): Promise<void> {
    return this.databases.write(shardId, async em => {
      if (await this.remember(em, allocationId, 'cancelled')) return;
      await em.update(SagaParticipant, { sagaId: allocationId }, { outcome: 'cancelled' });
      await this.keeper.release(em, orderId, allocationId);
    });
  }

  ship(shardId: number, orderId: string, allocationId: string) {
    return this.databases.write(shardId, em => this.keeper.ship(em, orderId, allocationId));
  }

  release(shardId: number, orderId: string, allocationId: string) {
    return this.databases.write(shardId, em => this.keeper.release(em, orderId, allocationId));
  }

  /** True when this is the first time the shard hears about the saga. */
  private async remember(em: EntityManager, sagaId: string, outcome: SagaParticipant['outcome']): Promise<boolean> {
    const result = await em.createQueryBuilder().insert().into(SagaParticipant)
      .values({ sagaId, outcome }).orIgnore().returning('saga_id').execute();
    return result.raw.length > 0;
  }
}
