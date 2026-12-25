import { Injectable } from '@nestjs/common';
import { InvalidInputError, NotFoundError } from '../common/errors';
import { DatabaseService } from './database.service';
import { Region } from './entities';

/**
 * Decides which shard has the data.
 *
 * Every id that lives in a shard starts with its region: DHK-ORD-1042 is a
 * Dhaka order, so it is in Dhaka's shard. No lookup per order is needed, only
 * the small region → shard table, which is kept in memory.
 */
@Injectable()
export class ShardRouter {
  private regions: Promise<Region[]> | null = null;

  constructor(private readonly databases: DatabaseService) {}

  all(): Promise<Region[]> {
    this.regions ??= this.load().catch(err => { this.regions = null; throw err; });
    return this.regions;
  }

  async shardOfRegion(regionId: string): Promise<number> {
    const region = (await this.all()).find(r => r.regionId === regionId);
    if (!region) throw new InvalidInputError(`Unknown region "${regionId}".`);
    return region.shardId;
  }

  /** "DHK-ORD-1042" → the shard of region DHK. */
  async shardOfId(id: string): Promise<number> {
    const region = (await this.all()).find(r => r.regionId === ShardRouter.regionOf(id));
    if (!region) throw new NotFoundError(id);
    return region.shardId;
  }

  static regionOf(id: string): string { return id.split('-', 1)[0]!.toUpperCase(); }

  private async load(): Promise<Region[]> {
    return (await this.databases.catalog()).getRepository(Region).find({ order: { shardId: 'ASC', regionId: 'ASC' } });
  }
}
