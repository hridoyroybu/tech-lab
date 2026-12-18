import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfig } from '../config/app-config';

/**
 * The Redis connection. Redis is a helper here, never required: if it is down,
 * `attempt` returns null and the service keeps working, only slower.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis | null;

  constructor(config: AppConfig) {
    this.client = config.redisUrl
      ? new Redis(config.redisUrl, {
          enableOfflineQueue: false, // don't make requests wait for a Redis that is down
          maxRetriesPerRequest: 1,
          connectTimeout: 1000,
          commandTimeout: 500,
          retryStrategy: times => Math.min(times * 200, 3000),
        })
      : null;
    this.client?.on('error', () => undefined); // reported as "unavailable" in Monitoring
  }

  async attempt<T>(command: (redis: Redis) => Promise<T>): Promise<T | null> {
    if (!this.client) return null;
    try {
      return await command(this.client);
    } catch {
      return null;
    }
  }

  get available(): boolean { return this.client?.status === 'ready'; }

  async onModuleDestroy(): Promise<void> { this.client?.disconnect(); }
}
