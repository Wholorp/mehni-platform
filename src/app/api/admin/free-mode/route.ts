/**
 * GET/POST /api/admin/free-mode
 *
 * GET  — returns current flag state.
 * POST — body { enabled: boolean } — upserts `free_mode_enabled` SystemSetting
 *        row and invalidates the in-process cache.
 *
 * Admin-only. Audit-logged. Toggling instantly changes checkQuota() behavior
 * across the platform (within the cache TTL, ~30s worst case for other
 * Node instances — on this single-PM2-fork server it's immediate).
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { logAdminAction } from "@/lib/audit"
import { invalidateFreeModeCache } from "@/lib/quota"

const KEY = "free_mode_enabled"

async function requireAdmin() {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") return null
  return session
}

export async function GET() {
  const session = await requireAdmin()
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const row = await prisma.systemSetting.findUnique({ where: { key: KEY } })
  return NextResponse.json({
    data: {
      enabled: row?.value === "true",
      updatedAt: row?.updatedAt ?? null,
    },
  })
}

const ToggleSchema = z.object({ enabled: z.boolean() })

export async function POST(req: NextRequest) {
  const session = await requireAdmin()
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  const parsed = ToggleSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 })

  const value = parsed.data.enabled ? "true" : "false"

  await prisma.systemSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value },
    update: { value },
  })

  invalidateFreeModeCache()

  await logAdminAction({
    adminId: session.userId,
    action: "toggle_free_mode",
    changes: { enabled: parsed.data.enabled },
  })

  return NextResponse.json({ data: { enabled: parsed.data.enabled } })
}
