import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../src/platform/rate-limit/index.js';

describe('RateLimiter', () => {
  it('counts down the remaining requests', () => {
    const limiter = new RateLimiter({ limit: 2, window: '1s' }, () => 0);

    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 1, retryAfterMs: 0 });
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 0, retryAfterMs: 0 });
  });

  it('tracks keys independently', () => {
    const limiter = new RateLimiter({ limit: 2, window: '1s' }, () => 0);
    limiter.hit('a');

    expect(limiter.hit('b').remaining).toBe(1);
  });

  it('starts a new window once the old one has passed', () => {
    let time = 0;
    const limiter = new RateLimiter({ limit: 2, window: '1s' }, () => time);
    limiter.hit('a');
    limiter.hit('a');
    time = 1000;

    expect(limiter.hit('a').remaining).toBe(1);
  });
});
