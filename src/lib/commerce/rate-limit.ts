interface Bucket {
  timestamps: number[]
}

const buckets = new Map<string, Bucket>()

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return request.headers.get('x-real-ip') ?? 'local'
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now()
  const cutoff = now - windowMs
  const bucket = buckets.get(key) ?? { timestamps: [] }
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff)

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    buckets.set(key, bucket)
    return { allowed: false, remaining: 0, retryAfterSeconds }
  }

  bucket.timestamps.push(now)
  buckets.set(key, bucket)

  if (buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((t) => t <= cutoff)) buckets.delete(k)
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    retryAfterSeconds: 0,
  }
}

export async function checkRateLimitAsync(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number; backend: 'upstash' | 'memory' }> {
  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/$/, '')
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

  if (restUrl && restToken) {
    try {
      const windowSec = Math.max(1, Math.ceil(windowMs / 1000))
      const bucketKey = `nxrl:${key}:${Math.floor(Date.now() / windowMs)}`
      const res = await fetch(`${restUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${restToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', bucketKey],
          ['EXPIRE', bucketKey, String(windowSec)],
        ]),
        signal: AbortSignal.timeout(2500),
      })
      if (res.ok) {
        const json = (await res.json()) as Array<{ result?: number }>
        const count = Number(json[0]?.result ?? 1)
        const allowed = count <= limit
        return {
          allowed,
          remaining: Math.max(0, limit - count),
          retryAfterSeconds: allowed ? 0 : windowSec,
          backend: 'upstash',
        }
      }
    } catch {
      // Fallback cleanly to in-memory limiter if Upstash is unreachable
    }
  }

  return { ...checkRateLimit(key, limit, windowMs), backend: 'memory' }
}
