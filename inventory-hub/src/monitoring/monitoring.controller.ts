import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RedisService } from '../cache/redis.service';
import { Public } from '../common/gateway.guard';
import { DatabaseService } from '../database/database.service';
import { ConsistencyChecker } from './consistency-checker';
import { HeartbeatService } from './heartbeat.service';
import { IndexLab } from './index-lab';
import { RequestTrail } from './request-trail';
import { ShardInspector } from './shard-inspector';

@Controller('monitoring')
export class MonitoringController {
  constructor(
    private readonly shards: ShardInspector,
    private readonly heartbeats: HeartbeatService,
    private readonly trail: RequestTrail,
    private readonly checker: ConsistencyChecker,
    private readonly indexLab: IndexLab,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async overview() {
    const [databases, instances, requests] = await Promise.all([this.shards.inspect(), this.heartbeats.alive(), this.trail.recent()]);
    return { ...databases, instances, requests, cacheUp: this.redis.available };
  }

  @Get('checks') async checks() { return { checks: await this.checker.run() }; }
  @Get('indexes') async indexes() { return { comparisons: await this.indexLab.compare() }; }
}

/** Used by Docker and the load balancer, so no gateway signature is needed. They reveal nothing. */
@Controller('health')
export class HealthController {
  constructor(private readonly databases: DatabaseService) {}

  @Get('live') @Public() live() { return { ok: true }; }

  /**
   * "Can this copy take requests?" Only the catalog is checked. If one shard is
   * down the other regions still work, so the copy must stay in service.
   */
  @Get('ready') @Public()
  async ready(@Res({ passthrough: true }) res: Response) {
    const ok = await this.databases.catalog().then(db => db.query('SELECT 1')).then(() => true, () => false);
    res.status(ok ? 200 : 503);
    return { ok };
  }
}
