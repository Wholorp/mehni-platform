type Bucket = { count: number; resetAt: number }

const globalRef = globalThis as unknown as {
  __rlBuckets?: Map<string, Bucket>
  __rlSweeper?: ReturnType<typeof setInterval>
}

if (!globalRef.__rlBuckets) {
  globalRef.__rlBuckets = new Map()
}
if (!globalRef.__rlSweeper) {
  globalRef.__rlSweeper = setInterval(() => {
    const now = Date.now()
    for (const [k, b] of globalRef.__rlBuckets!) {
      if (b.resetAt < now) globalRef.__rlBuckets!.delete(k)
    }
  }, 60_000)
  if (typeof globalRef.__rlSweeper?.unref === "function") globalRef.__rlSweeper.unref()
}

const buckets = globalRef.__rlBuckets

export function rateLimit(
  key: string,
  opts: { max: number; windowMs: number }
): { ok: boolean; remaining: number; resetAt: number } {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.resetAt < now) {
    const fresh: Bucket = { count: 1, resetAt: now + opts.windowMs }
    buckets.set(key, fresh)
    return { ok: true, remaining: opts.max - 1, resetAt: fresh.resetAt }
  }
  if (b.count >= opts.max) {
    return { ok: false, remaining: 0, resetAt: b.resetAt }
  }
  b.count += 1
  return { ok: true, remaining: opts.max - b.count, resetAt: b.resetAt }
}
