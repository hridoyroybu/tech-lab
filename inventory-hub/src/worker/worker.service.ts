import { Injectable, Logger } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseService } from '../database/database.service';
import { SagaRunner } from '../orders/saga-runner';
import { SampleService } from '../samples/sample.service';

/** Background work: finishes interrupted cross-shard orders and loads sample data. */
@Injectable()
export class WorkerService {
  private readonly logger = new Logger(WorkerService.name);
  private running = true;

  constructor(
    private readonly databases: DatabaseService,
    private readonly sagas: SagaRunner,
    private readonly samples: SampleService,
  ) {}

  async start(): Promise<void> {
    await this.samples.failInterrupted().catch(err => this.logger.warn(String(err)));
    // Each shard has its own loop, so one shard being down doesn't stop the others.
    await Promise.all([
      this.repeat('samples', 1000, () => this.samples.runNext()),
      ...this.databases.shardIds.map(id => this.repeat(`sagas of shard ${id}`, 2000, () => this.resumeSagas(id))),
    ]);
  }

  stop(): void { this.running = false; }

  async resumeSagas(shardId: number): Promise<void> {
    for (const sagaId of await this.sagas.claimDue(shardId)) {
      const { finished } = await this.sagas.run(shardId, sagaId);
      this.logger.log(`Saga ${sagaId} on shard ${shardId}: ${finished ? 'finished' : 'another shard is down, will retry'}`);
    }
  }

  private async repeat(name: string, pauseMs: number, work: () => Promise<unknown>): Promise<void> {
    while (this.running) {
      try {
        await work();
      } catch (err) {
        this.logger.warn(`${name}: ${err instanceof Error ? err.message : err}`);
      }
      await sleep(pauseMs);
    }
  }
}
