import ms from 'ms';
import { DEFAULT_RATE_LIMIT, type RateLimitConfig } from './config.js';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

interface Bucket {
  startedAt: number;
  count: number;
}

/** In-memory fixed-window request limiter. */
export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    config: RateLimitConfig = DEFAULT_RATE_LIMIT,
    private readonly now: () => number = Date.now,
  ) {
    this.limit = config.limit;
    this.windowMs = ms(config.window as ms.StringValue);
  }

  /** Registers one request for `key` and says whether it may proceed. */
  hit(key: string): RateLimitDecision {
    const time = this.now();
    let bucket = this.buckets.get(key);

    if (!bucket || time - bucket.startedAt >= this.windowMs) {
      bucket = { startedAt: time, count: 0 };
      this.buckets.set(key, bucket);
    }

    const allowed = bucket.count <= this.limit;
    if (allowed) bucket.count += 1;

    return {
      allowed,
      remaining: Math.max(0, this.limit - bucket.count),
      retryAfterMs: allowed ? 0 : bucket.startedAt + this.windowMs - time,
    };
  }

  /** Forgets the state of one key. */
  reset(key: string): void {
    this.buckets.delete(key);
  }
}
