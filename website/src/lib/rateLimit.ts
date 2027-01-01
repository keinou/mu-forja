type Bucket = { timestamps: number[] };

declare global {
  // eslint-disable-next-line no-var
  var __muforjaRateBuckets: Map<string, Bucket> | undefined;
}

function store(): Map<string, Bucket> {
  if (!global.__muforjaRateBuckets) {
    global.__muforjaRateBuckets = new Map<string, Bucket>();
  }
  return global.__muforjaRateBuckets;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const buckets = store();

  // Periodic cleanup to keep memory bounded
  if (buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      b.timestamps = b.timestamps.filter((t) => t > cutoff);
      if (b.timestamps.length === 0) buckets.delete(k);
    }
  }

  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    buckets.set(key, bucket);
  }
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxAttempts) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  bucket.timestamps.push(now);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxAttempts - bucket.timestamps.length),
  };
}

export function clearRateLimit(key: string): void {
  store().delete(key);
}
