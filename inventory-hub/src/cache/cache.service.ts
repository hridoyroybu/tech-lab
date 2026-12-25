import { Injectable } from '@nestjs/common';
import { isConnectionError } from '../common/errors';
import { RequestContext } from '../common/request-context';
import { RedisService } from './redis.service';

export interface Remembered<T> { value: T; stale: boolean }

/**
 * Cache-aside: look in Redis first; if it isn't there, ask the database and
 * keep the answer for a short time.
 */
@Injectable()
export class CacheService {
  private static readonly PREFIX = 'inventory:cache:';
  private static readonly KEEP_STALE_SECONDS = 3600;
  private readonly loading = new Map<string, Promise<unknown>>();

  constructor(private readonly redis: RedisService) {}

  async remember<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
    // Someone who just made a change must see it, so they skip the cached copy.
    const skip = RequestContext.current()?.strongReads ?? false;
    const cached = skip ? null : await this.get<T>(key);
    RequestContext.current()?.cache.push({ key, hit: cached !== null });
    if (cached !== null) return cached;
    return this.loadOnce(key, async () => {
      const value = await load();
      await this.set(key, seconds, value);
      return value;
    });
  }

  /**
   * Like remember(), but keeps an extra old copy. If the databases can't
   * answer, the old copy is returned and marked as stale.
   */
  async rememberWithFallback<T>(key: string, seconds: number, load: () => Promise<T>): Promise<Remembered<T>> {
    const fallbackKey = `${key}:last-good`;
    try {
      const value = await this.remember(key, seconds, async () => {
        const fresh = await load();
        await this.set(fallbackKey, CacheService.KEEP_STALE_SECONDS, fresh);
        return fresh;
      });
      return { value, stale: false };
    } catch (err) {
      const old = isConnectionError(err) ? await this.get<T>(fallbackKey) : null;
      if (old === null) throw err;
      return { value: old, stale: true };
    }
  }

  async forget(...keys: string[]): Promise<void> {
    await this.redis.attempt(r => r.del(...keys.map(k => CacheService.PREFIX + k)));
  }

  /** 50 requests for the same missing key cause one database query, not 50 (per API copy). */
  private loadOnce<T>(key: string, load: () => Promise<T>): Promise<T> {
    const running = this.loading.get(key) as Promise<T> | undefined;
    if (running) return running;
    const promise = load().finally(() => this.loading.delete(key));
    this.loading.set(key, promise);
    return promise;
  }

  private async get<T>(key: string): Promise<T | null> {
    const text = await this.redis.attempt(r => r.get(CacheService.PREFIX + key));
    return text ? (JSON.parse(text) as T) : null;
  }

  private async set(key: string, seconds: number, value: unknown): Promise<void> {
    await this.redis.attempt(r => r.set(CacheService.PREFIX + key, JSON.stringify(value), 'EX', seconds));
  }
}
