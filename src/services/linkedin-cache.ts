/**
 * In-memory TTL cache for LinkedIn Claude-enhancement output.
 *
 * Scope: per-process. Good enough for a single PM2 instance (our current
 * deploy). If the service scales to multiple nodes, swap the backend for
 * Redis — the public API here (get/set + buildKey) is stable.
 *
 * Only the AI enhancement payload is cached. Rule-based scoring is cheap
 * (<1ms) and is never cached — it always recomputes from the latest rules.
 */

import { createHash } from "crypto"
import type { LinkedInEnhancement } from "@/types"

const PROMPT_VERSION = "linkedin-enh-v1"

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000 // 24h
const MAX_ENTRIES = 500

interface Entry {
  value: LinkedInEnhancement
  expiresAt: number
}

const store = new Map<string, Entry>()

function evictIfNeeded(): void {
  if (store.size <= MAX_ENTRIES) return
  // Drop oldest insertion (Map preserves order).
  const firstKey = store.keys().next().value
  if (firstKey !== undefined) store.delete(firstKey)
}

function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex")
}

export function buildCacheKey(params: {
  url: string
  profileText: string
  scoringVersion: string
}): string {
  const contentHash = sha256(params.profileText.trim())
  // URL can be empty; normalize to avoid key drift on casing/whitespace.
  const url = (params.url || "").trim().toLowerCase()
  return `${PROMPT_VERSION}|${params.scoringVersion}|${url}|${contentHash}`
}

export function getCached(key: string): LinkedInEnhancement | null {
  const hit = store.get(key)
  if (!hit) return null
  if (hit.expiresAt < Date.now()) {
    store.delete(key)
    return null
  }
  return hit.value
}

export function setCached(
  key: string,
  value: LinkedInEnhancement,
  ttlMs: number = DEFAULT_TTL_MS
): void {
  store.set(key, { value, expiresAt: Date.now() + ttlMs })
  evictIfNeeded()
}

/** Test/admin helper — not wired to any route. */
export function clearCache(): void {
  store.clear()
}
