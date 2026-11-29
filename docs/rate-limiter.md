# Request rate limiter

`server/src/platform/rate-limit` is a small in-memory, fixed-window limiter.
It is a demo sample and is not wired into the app.

```ts
const limiter = new RateLimiter({ limit: 60, window: '1m' });
const { allowed, retryAfterMs } = limiter.hit(clientId);
```

| Option | Meaning | Default |
|---|---|---|
| `limit` | Requests allowed per key in one window | `60` |
| `window` | Duration string understood by `ms` | `1m` |

State lives in one process and is lost on restart.
