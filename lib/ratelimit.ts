/**
 * Per-student token bucket (per-IP before sign-in existed; the key is the
 * caller's choice).
 *
 * Deliberately in-process: it needs no infrastructure and stops a single
 * client from draining the OpenRouter balance during the MVP. Its limits are
 * real and must be understood before this sees public traffic — the counter is
 * per serverless instance and resets on every cold start, so the effective
 * global limit is this limit times the number of live instances. Swap the body
 * of `take()` for Upstash/Redis when that matters; the signature is the only
 * thing callers depend on.
 */

import { cfgInt } from "./config";

// Read per call so an admin change applies to the next request.
const capacity = () => Math.max(1, cfgInt("DSOLVE_RATE_BURST"));
const refillPerMs = () => Math.max(1, cfgInt("DSOLVE_RATE_PER_MINUTE")) / 60_000;
const IDLE_EVICT_MS = 10 * 60_000;

interface Bucket {
  tokens: number;
  updated: number;
}

const buckets = new Map<string, Bucket>();

function evictStale(now: number) {
  if (buckets.size < 1000) return;
  for (const [key, b] of buckets) {
    if (now - b.updated > IDLE_EVICT_MS) buckets.delete(key);
  }
}

export interface RateLimitResult {
  ok: boolean;
  /** Seconds until the next token is available. Only meaningful when `!ok`. */
  retryAfter: number;
}

export function take(key: string): RateLimitResult {
  const now = Date.now();
  const CAPACITY = capacity();
  const REFILL_PER_MS = refillPerMs();
  evictStale(now);

  const bucket = buckets.get(key) ?? { tokens: CAPACITY, updated: now };
  bucket.tokens = Math.min(CAPACITY, bucket.tokens + (now - bucket.updated) * REFILL_PER_MS);
  bucket.updated = now;

  if (bucket.tokens < 1) {
    buckets.set(key, bucket);
    return { ok: false, retryAfter: Math.ceil((1 - bucket.tokens) / REFILL_PER_MS / 1000) };
  }

  bucket.tokens -= 1;
  buckets.set(key, bucket);
  return { ok: true, retryAfter: 0 };
}

/** Best-effort client identity. Behind a proxy the first XFF hop is the client. */
export function clientKey(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return headers.get("x-real-ip") ?? "local";
}

/** Test seam. */
export const __reset = () => buckets.clear();
