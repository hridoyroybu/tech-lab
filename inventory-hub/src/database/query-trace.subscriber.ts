import type { AfterQueryEvent, DataSource, EntitySubscriberInterface } from 'typeorm';
import { RequestContext } from '../common/request-context';

/**
 * TypeORM calls this after every query. It notes which database answered and
 * how long it took, so the Monitoring tab shows real traffic and the business
 * code contains no monitoring at all.
 */
export class QueryTraceSubscriber implements EntitySubscriberInterface {
  constructor(private readonly database: string) {}

  static attach(dataSource: DataSource, database: string): void {
    dataSource.subscribers.push(new QueryTraceSubscriber(database));
  }

  afterQuery(event: AfterQueryEvent): void {
    RequestContext.current()?.recordQuery(this.database, event.executionTime ?? 0);
  }
}
