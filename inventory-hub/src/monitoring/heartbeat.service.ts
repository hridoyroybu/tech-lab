import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { RedisService } from '../cache/redis.service';
import { AppConfig } from '../config/app-config';

export interface Instance { name: string; role: string; startedAt: string; lastSeen: number; memoryMb: number }

const KEY = 'inventory:instances';
const EVERY_MS = 5000;

/** Every running copy says "I am alive" every 5 seconds. Silent for 15 seconds = gone. */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly startedAt = new Date().toISOString();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly redis: RedisService, private readonly config: AppConfig) {}

  onApplicationBootstrap(): void {
    if (process.env['NODE_ENV'] === 'test') return;
    void this.beat();
    this.timer = setInterval(() => void this.beat(), EVERY_MS).unref();
  }

  onModuleDestroy(): void { if (this.timer) clearInterval(this.timer); }

  async alive(): Promise<Instance[]> {
    const all = Object.values((await this.redis.attempt(r => r.hgetall(KEY))) ?? {}).map(t => JSON.parse(t) as Instance);
    const gone = all.filter(i => Date.now() - i.lastSeen > 60_000);
    if (gone.length) await this.redis.attempt(r => r.hdel(KEY, ...gone.map(i => i.name)));
    return all.filter(i => Date.now() - i.lastSeen < EVERY_MS * 3).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  }

  private async beat(): Promise<void> {
    const me: Instance = {
      name: this.config.instance, role: this.config.role, startedAt: this.startedAt, lastSeen: Date.now(),
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
    };
    await this.redis.attempt(r => r.hset(KEY, me.name, JSON.stringify(me)));
  }
}
