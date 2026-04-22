import { NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { interviewService } from "@/services/interview.service"
import { InterviewStartSchema } from "@/lib/schemas"
import { apiError } from "@/lib/errors"
import { rateLimit } from "@/lib/rate-limit"
import { checkQuota, trackUsage } from "@/lib/quota"

export async function GET() {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const items = await interviewService.list(session.userId)
  return NextResponse.json({ data: items })
}

export async function POST(req: Request) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const rl = rateLimit(`interview-start:${session.userId}`, { max: 10, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) return NextResponse.json({ error: "محاولات كثيرة" }, { status: 429 })

  const quota = await checkQuota(session.userId, "interview")
  if (!quota.allowed) {
    return NextResponse.json(
      { error: "تجاوزت حد المقابلات الشهري — يرجى ترقية الباقة", code: "QUOTA_EXCEEDED" },
      { status: 402 }
    )
  }

  let body: unknown
  try { body = await req.json() } catch { body = {} }
  const parsed = InterviewStartSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 })
  }

  try {
    const { interview, turn } = await interviewService.start({
      userId: session.userId,
      lang: parsed.data.language,
      targetRole: parsed.data.targetRole ?? null,
      level: parsed.data.level,
      mode: parsed.data.mode,
      cvId: parsed.data.cvId ?? null,
    })
    await trackUsage(session.userId, "interview", { interviewId: interview.id })
    return NextResponse.json({ data: { interviewId: interview.id, turn } })
  } catch (err) {
    if (err instanceof Error && err.message === "CV_REQUIRED") {
      return NextResponse.json(
        { error: "ارفع سيرتك الذاتية أولاً قبل بدء المقابلة", code: "CV_REQUIRED" },
        { status: 400 }
      )
    }
    return apiError(err)
  }
}
