import type { ManagedDatabase } from './managed-database';

const CHECK_EVERY_MS = 3000;

/**
 * Is a read copy still receiving changes from its shard? A copy that lost the
 * connection keeps answering, but with old data, so it must not be preferred.
 * The answer is remembered for a few seconds to avoid asking on every read.
 */
export class ReplicaWatch {
  private checkedAt = 0;
  private following: Promise<boolean> = Promise.resolve(false);

  constructor(private readonly replica: ManagedDatabase) {}

  isFollowing(): Promise<boolean> {
    if (Date.now() - this.checkedAt > CHECK_EVERY_MS) {
      this.checkedAt = Date.now();
      this.following = this.ask();
    }
    return this.following;
  }

  private async ask(): Promise<boolean> {
    try {
      const rows = await (await this.replica.connection()).query(`SELECT 1 FROM pg_stat_wal_receiver WHERE status = 'streaming'`) as unknown[];
      return rows.length > 0;
    } catch {
      return false;
    }
  }
}
