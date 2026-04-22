import { prisma } from "@/lib/prisma"

// ─── Free-mode gate ───────────────────────────────────────────────────────────
// Admin can toggle the platform to behave as if every user is on the most
// generous plan, regardless of their actual `plan` column. Used for promos,
// incidents, or "free for everyone" campaigns. The flag lives in the
// SystemSetting table (key = "free_mode_enabled", value = "true" | "false").
//
// Cached in-process for 30s so the DB isn't hit on every quota check.
let _freeModeCache: { value: boolean; expiresAt: number } | null = null
const FREE_MODE_TTL_MS = 30_000

export async function isFreeMode(): Promise<boolean> {
  const now = Date.now()
  if (_freeModeCache && _freeModeCache.expiresAt > now) return _freeModeCache.value
  const row = await prisma.systemSetting.findUnique({
    where: { key: "free_mode_enabled" },
  })
  const value = row?.value === "true"
  _freeModeCache = { value, expiresAt: now + FREE_MODE_TTL_MS }
  return value
}

/** Invalidate cache — call immediately after admin toggles the flag. */
export function invalidateFreeModeCache() {
  _freeModeCache = null
}

interface PlanLimits {
  maxCvs: number
  maxAnalyses: number
  maxTailoring: number
  maxInterviews: number
  maxMatch: number
  maxExports: number
}

const PLAN_LIMITS: Record<string, PlanLimits> = {
  FREE: {
    maxCvs: 1,
    maxAnalyses: 3,
    maxTailoring: 0,
    maxInterviews: 0,
    maxMatch: 0,
    maxExports: 3,
  },
  PRO: {
    maxCvs: 10,
    maxAnalyses: 999,
    maxTailoring: 10,
    maxInterviews: 10,
    maxMatch: 25,
    maxExports: 999,
  },
  ENTERPRISE: {
    maxCvs: 999,
    maxAnalyses: 999,
    maxTailoring: 999,
    maxInterviews: 999,
    maxMatch: 999,
    maxExports: 999,
  },
}

export function getLimits(plan: string): PlanLimits {
  return PLAN_LIMITS[plan] ?? PLAN_LIMITS.FREE
}

async function getMonthlyUsage(userId: string, feature: string): Promise<number> {
  const startOfMonth = new Date()
  startOfMonth.setDate(1)
  startOfMonth.setHours(0, 0, 0, 0)
  return prisma.usageLog.count({
    where: { userId, feature, createdAt: { gte: startOfMonth } },
  })
}

export async function checkQuota(
  userId: string,
  feature: string
): Promise<{ allowed: boolean; used: number; limit: number; plan: string }> {
  // Free-mode short-circuit: everyone gets ENTERPRISE-equivalent limits. We
  // still return the user's real plan so usage logs/audits stay truthful.
  if (await isFreeMode()) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true },
    })
    return { allowed: true, used: 0, limit: 999, plan: user?.plan ?? "FREE" }
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true },
  })
  const plan = user?.plan ?? "FREE"
  const limits = getLimits(plan)

  let limit: number
  switch (feature) {
    case "cv_upload": {
      const cvCount = await prisma.cV.count({ where: { userId, deletedAt: null } })
      return { allowed: cvCount < limits.maxCvs, used: cvCount, limit: limits.maxCvs, plan }
    }
    case "cv_analyze":
      limit = limits.maxAnalyses; break
    case "cv_tailor":
      limit = limits.maxTailoring; break
    case "interview":
      limit = limits.maxInterviews; break
    case "match":
      limit = limits.maxMatch; break
    case "cv_export":
      limit = limits.maxExports; break
    default:
      return { allowed: true, used: 0, limit: 999, plan }
  }

  const used = await getMonthlyUsage(userId, feature)
  return { allowed: used < limit, used, limit, plan }
}

export async function trackUsage(userId: string, feature: string, metadata?: Record<string, unknown>) {
  await prisma.usageLog.create({
    data: {
      userId,
      feature,
      metadata: metadata as object ?? undefined,
    },
  })
}
