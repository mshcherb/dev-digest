export interface RateLimitConfig {
  /** Maximum number of requests per key inside one window. */
  limit: number;
  /** Window length as a duration string, e.g. "30s" or "1m". */
  window: string;
}

export const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  limit: 60,
  window: '1m',
};
