import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { scoringService } from "@/services/scoring.service"
import { getServerSession } from "@/lib/auth-session"
import { checkQuota, trackUsage } from "@/lib/quota"
import type { ApiResponse } from "@/types"

// POST /api/cv/[id]/analyze — re-analyze an existing CV
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await params

  const quota = await checkQuota(session.userId, "cv_analyze")
  if (!quota.allowed) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "تجاوزت حد التحليل الشهري — يرجى ترقية الباقة" },
      { status: 402 }
    )
  }

  const cv = await prisma.cV.findFirst({
    where: { id, userId: session.userId, deletedAt: null },
  })

  if (!cv) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "CV not found" },
      { status: 404 }
    )
  }

  if (!cv.parsedContent) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "CV has not been parsed yet. Please wait or re-upload." },
      { status: 400 }
    )
  }

  let scores
  try {
    scores = await scoringService.score(
      cv.parsedContent as unknown as Parameters<typeof scoringService.score>[0]
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to score CV"
    return NextResponse.json<ApiResponse<null>>({ error: message }, { status: 500 })
  }

  const updated = await prisma.cV.update({
    where: { id },
    data: {
      atsScore: scores.atsScore,
      structureScore: scores.structureScore,
      contentScore: scores.contentScore,
      keywordScore: scores.keywordScore,
      experienceScore: scores.experienceScore,
      saudiMarketScore: scores.saudiMarketScore,
      overallScore: scores.overallScore,
      issues: scores.issues as object[],
      fixes: scores.fixes as object[],
    },
  })

  // Store analysis record
  await prisma.analysis.create({
    data: {
      cvId: id,
      userId: session.userId,
      type: "CV_ANALYSIS",
      result: scores as object,
    },
  })

  await trackUsage(session.userId, "cv_analyze", { cvId: id })

  return NextResponse.json<ApiResponse<typeof updated>>({ data: updated })
}
