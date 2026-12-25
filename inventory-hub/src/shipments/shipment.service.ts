import { Injectable } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { ConflictError, NotFoundError } from '../common/errors';
import { mergeNewest, PageQuery, type Page } from '../common/paging';
import { OptionalText } from '../common/validation';
import { DatabaseService } from '../database/database.service';
import { Shipment, SHIPMENT_STATUSES, type ShipmentStatus } from '../database/entities';
import { ShardRouter } from '../database/shard-router';

const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || undefined : undefined));

export class ShipmentQuery extends PageQuery {
  @Transform(({ value }) => value || undefined) @IsOptional() @IsIn(SHIPMENT_STATUSES) status?: ShipmentStatus;
  @upper() @OptionalText('Storage', 24) storageId?: string;
  @upper() @OptionalText('Order', 40) orderId?: string;
}

@Injectable()
export class ShipmentService {
  constructor(private readonly databases: DatabaseService, private readonly router: ShardRouter) {}

  async search(query: ShipmentQuery): Promise<Page<Shipment & { shardId: number }>> {
    const shardIds = query.storageId ? [await this.router.shardOfId(query.storageId)] : undefined;
    const { results, unavailable } = await this.databases.readAll(async (em, shardId) => {
      const filtered = em.createQueryBuilder(Shipment, 's').where('TRUE');
      if (query.status) filtered.andWhere('s.status = :status', { status: query.status });
      if (query.storageId) filtered.andWhere('s.storageId = :storageId', { storageId: query.storageId });
      if (query.orderId) filtered.andWhere('s.orderId = :orderId', { orderId: query.orderId });
      const page = filtered.clone().orderBy('s.createdAt', 'DESC').addOrderBy('s.shipmentId', 'DESC').limit(query.limit + 1);
      if (query.cursor) page.andWhere('(s.createdAt, s.shipmentId) < (:t, :id)', { t: query.cursor.createdAt, id: query.cursor.id });
      const [total, rows] = await Promise.all([filtered.getCount(), page.getMany()]);
      return { total, rows: rows.map(r => ({ ...r, shardId })) };
    }, shardIds);
    return {
      ...mergeNewest(results.map(r => r.value.rows), query.limit, s => s.shipmentId),
      total: results.reduce((n, r) => n + r.value.total, 0),
      unavailableShards: unavailable,
    };
  }

  /** "The parcel is packed". It becomes "shipped" when the whole order is shipped. */
  async pack(shipmentId: string): Promise<Shipment> {
    return this.databases.write(await this.router.shardOfId(shipmentId), async em => {
      const shipment = await em.findOne(Shipment, { where: { shipmentId }, lock: { mode: 'pessimistic_write' } });
      if (!shipment) throw new NotFoundError(`Shipment ${shipmentId}`);
      if (shipment.status !== 'created') throw new ConflictError(`${shipmentId} is already ${shipment.status}.`);
      shipment.status = 'packed';
      return em.save(shipment);
    });
  }
}
