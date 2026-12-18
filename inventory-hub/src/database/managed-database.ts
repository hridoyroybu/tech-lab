import { DataSource } from 'typeorm';
import { DatabaseUnavailableError } from '../common/errors';
import { QueryTraceSubscriber } from './query-trace.subscriber';

export interface ManagedDatabaseOptions {
  name: string;
  url: string;
  entities: Function[];
  migrations?: Function[];
  poolSize: number;
}

/**
 * One database with its connection pool. Connects on first use and again after
 * an outage, so the service starts and keeps running while a database is down.
 */
export class ManagedDatabase {
  readonly name: string;
  private readonly dataSource: DataSource;
  private connecting: Promise<DataSource> | null = null;

  constructor(options: ManagedDatabaseOptions) {
    this.name = options.name;
    this.dataSource = new DataSource({
      type: 'postgres',
      url: options.url,
      applicationName: `inventory-hub ${options.name}`,
      entities: options.entities,
      migrations: options.migrations ?? [],
      synchronize: false, // tables change only through migrations
      poolSize: options.poolSize,
      connectTimeoutMS: 1500,
      // A stuck query or lock is cancelled instead of holding a connection forever.
      extra: { statement_timeout: 20_000, lock_timeout: 5_000, idle_in_transaction_session_timeout: 30_000 },
      poolErrorHandler: () => undefined, // an idle connection dropped; the pool opens a new one
    });
  }

  async connection(): Promise<DataSource> {
    if (this.dataSource.isInitialized) return this.dataSource;
    this.connecting ??= this.open().finally(() => { this.connecting = null; });
    return this.connecting;
  }

  private async open(): Promise<DataSource> {
    try {
      await this.dataSource.initialize();
      QueryTraceSubscriber.attach(this.dataSource, this.name);
      return this.dataSource;
    } catch (err) {
      throw new DatabaseUnavailableError(this.name, err);
    }
  }

  async close(): Promise<void> {
    if (this.dataSource.isInitialized) await this.dataSource.destroy();
  }
}
