import type { Request, RequestHandler } from 'express';

interface BucketEntry {
  tokens: number;
  lastRefillMs: number;
}

export interface TokenBucketOptions {
  readonly capacity: number;
  readonly refillPerMinute: number;
  readonly bucketName: string;
}

export class TokenBucketLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private lastSweepMs = Date.now();

  constructor(opts: TokenBucketOptions) {
    this.capacity = opts.capacity;
    this.refillPerMs = opts.refillPerMinute / 60_000;
  }

  public consume(key: string, nowMs = Date.now()): {
    allowed: boolean;
    retryAfterSeconds: number;
    remaining: number;
  } {
    if (nowMs - this.lastSweepMs > 120_000) {
      this.sweep(nowMs);
    }

    const existing = this.buckets.get(key);
    let tokens = this.capacity;
    if (existing) {
      const elapsed = Math.max(0, nowMs - existing.lastRefillMs);
      tokens = Math.min(
        this.capacity,
        existing.tokens + elapsed * this.refillPerMs
      );
    }

    if (tokens < 1) {
      const deficit = 1 - tokens;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(deficit / this.refillPerMs / 1000)
      );
      this.buckets.set(key, { tokens, lastRefillMs: nowMs });
      return {
        allowed: false,
        retryAfterSeconds,
        remaining: 0,
      };
    }

    const remaining = tokens - 1;
    this.buckets.set(key, { tokens: remaining, lastRefillMs: nowMs });
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.floor(remaining),
    };
  }

  private sweep(nowMs: number): void {
    this.lastSweepMs = nowMs;
    const staleThresholdMs = 10 * 60_000;
    for (const [k, entry] of this.buckets.entries()) {
      if (nowMs - entry.lastRefillMs > staleThresholdMs) {
        this.buckets.delete(k);
      }
    }
  }
}

function clientKeyFromReq(req: Request): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const uidHeader = req.headers['x-clearterms-uid'];
  const uid =
    typeof uidHeader === 'string' && uidHeader.length <= 64
      ? uidHeader.trim()
      : '';
  return uid ? `${ip}:${uid}` : ip;
}

export function createRateLimitMiddleware(
  opts: TokenBucketOptions
): RequestHandler {
  const limiter = new TokenBucketLimiter(opts);
  return (req, res, next) => {
    const key = clientKeyFromReq(req);
    const decision = limiter.consume(key);
    res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      res.status(429).json({
        error: `Rate limit reached (${opts.bucketName}). Please wait ${decision.retryAfterSeconds}s and try again.`,
        retryAfterSeconds: decision.retryAfterSeconds,
      });
      return;
    }
    next();
  };
}

export const meteredRateLimiter = createRateLimitMiddleware({
  bucketName: 'metered-ai',
  capacity: 12,
  refillPerMinute: 18,
});

export const deterministicRateLimiter = createRateLimitMiddleware({
  bucketName: 'deterministic-calc',
  capacity: 60,
  refillPerMinute: 90,
});
