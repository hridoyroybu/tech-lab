import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from './database.service';

/** Creates or updates the tables. Runs as its own short-lived container before the API starts. */
@Injectable()
export class Migrator {
  private readonly logger = new Logger(Migrator.name);

  constructor(private readonly databases: DatabaseService) {}

  async run(): Promise<void> {
    const shards = this.databases.shardIds.map(async id => ({ name: `shard-${id}`, db: await this.databases.primary(id) }));
    const targets = [{ name: 'catalog', db: await this.databases.catalog() }, ...(await Promise.all(shards))];
    for (const { name, db } of targets) {
      const applied = await db.runMigrations({ transaction: 'each' });
      this.logger.log(`${name}: ${applied.length ? applied.map(m => m.name).join(', ') : 'already up to date'}`);
    }
  }
}
