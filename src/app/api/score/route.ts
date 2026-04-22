import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { employabilityService } from "@/services/employability.service"
import { getServerSession } from "@/lib/auth-session"
import type { ApiResponse } from "@/types"

// GET /api/score — get current employability score
export async function GET() {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  const [existing, latestCV, latestLinkedIn] = await Promise.all([
    prisma.employabilityScore.findUnique({ where: { userId: session.userId } }),
    prisma.cV.findFirst({
      where: { userId: session.userId, deletedAt: null, isProcessing: false },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
    prisma.linkedInAnalysis.findFirst({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ])

  let stale = false
  if (existing) {
    const scoreAt = existing.updatedAt.getTime()
    if (latestCV && latestCV.updatedAt.getTime() > scoreAt) stale = true
    if (latestLinkedIn && latestLinkedIn.createdAt.getTime() > scoreAt) stale = true
  }

  const payload = existing ? { ...existing, stale } : null
  return NextResponse.json<ApiResponse<typeof payload>>({ data: payload })
}

// POST /api/score — recalculate employability score
export async function POST() {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  let result
  try {
    result = await employabilityService.calculate(session.userId)
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to calculate score"
    return NextResponse.json<ApiResponse<null>>({ error: message }, { status: 500 })
  }
  return NextResponse.json<ApiResponse<typeof result>>({ data: result })
}
