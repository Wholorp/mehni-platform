/**
 * POST /api/cv/[id]/tailor
 * Takes a raw job posting + an existing CV and returns a tailored version.
 * No Job DB record required — job posting is passed inline.
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { tailoringService } from "@/services/tailoring.service"
import { matchService } from "@/services/match.service"
import { getServerSession } from "@/lib/auth-session"
import { checkQuota, trackUsage } from "@/lib/quota"
import type { ApiResponse, ParsedCV } from "@/types"

export const runtime = "nodejs"
export const maxDuration = 60

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await params

  const quota = await checkQuota(session.userId, "cv_tailor")
  if (!quota.allowed) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "تجاوزت حد التخصيص الشهري — يرجى ترقية الباقة" },
      { status: 402 }
    )
  }

  const cv = await prisma.cV.findFirst({
    where: { id, userId: session.userId, deletedAt: null },
  })

  if (!cv?.parsedContent) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "CV not found" },
      { status: 404 }
    )
  }

  const body = await req.json() as { jobTitle?: string; jobPosting: string }
  const { jobTitle = "Target Role", jobPosting } = body

  if (!jobPosting?.trim()) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "Job posting text is required" },
      { status: 400 }
    )
  }

  // Extract structured data from the raw job posting
  let jobData
  try {
    jobData = await matchService.extractJobData(jobPosting)
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze job posting"
    return NextResponse.json<ApiResponse<null>>({ error: message }, { status: 500 })
  }

  // Tailor the CV to match the job
  const parsed = cv.parsedContent as unknown as ParsedCV
  let tailored
  try {
    tailored = await tailoringService.tailor(parsed, jobData, jobTitle)
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to tailor CV"
    return NextResponse.json<ApiResponse<null>>({ error: message }, { status: 500 })
  }

  // Compute match score before + after to show the user the improvement.
  const matchBefore = matchService.computeMatchScore(
    matchService.cvSkillSet(parsed),
    jobData.skills
  )
  const tailoredCV: ParsedCV = { ...parsed, skills: tailored.skills, experience: tailored.experience, summary: tailored.summary }
  const matchAfter = matchService.computeMatchScore(
    matchService.cvSkillSet(tailoredCV),
    jobData.skills
  )
  tailored.match_before = matchBefore
  tailored.match_after = matchAfter

  // Save tailored CV — create a temporary Job record to satisfy the FK
  const tempJob = await prisma.job.create({
    data: {
      userId: session.userId,
      title: jobTitle,
      description: jobPosting.slice(0, 5000),
      extractedData: jobData as object,
    },
  })

  const result = await prisma.tailoredCV.create({
    data: {
      originalCvId: id,
      jobId: tempJob.id,
      content: tailored as object,
    },
  })

  await trackUsage(session.userId, "cv_tailor", { cvId: id, jobTitle })

  return NextResponse.json<ApiResponse<{
    tailoredId: string
    jobTitle: string
    matchBefore: number
    matchAfter: number
    keywordsInjected: string[]
    derivedSkillsAdded: string[]
    changesMade: string[]
    atsImprovements: string[]
    requiredSkills: string[]
    stillMissing: string[]
  }>>({
    data: {
      tailoredId: result.id,
      jobTitle,
      matchBefore,
      matchAfter,
      keywordsInjected: tailored.keywords_injected ?? [],
      derivedSkillsAdded: tailored.derived_skills_added ?? [],
      changesMade: tailored.changes_made ?? [],
      atsImprovements: tailored.ats_improvements ?? [],
      requiredSkills: jobData.skills ?? [],
      stillMissing: (() => {
        const bag = matchService.cvSkillSet(tailoredCV)
        return (jobData.skills ?? []).filter((s) => !matchService.skillMatchesBag(s, bag))
      })(),
    },
  })
}
