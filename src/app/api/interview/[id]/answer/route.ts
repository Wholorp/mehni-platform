import { NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { interviewService } from "@/services/interview.service"
import { InterviewAnswerSchema } from "@/lib/schemas"
import { rateLimit } from "@/lib/rate-limit"
import { apiError } from "@/lib/errors"

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await ctx.params

  const rl = rateLimit(`interview-answer:${session.userId}`, { max: 60, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) return NextResponse.json({ error: "محاولات كثيرة" }, { status: 429 })

  let body: unknown
  try { body = await req.json() } catch { body = {} }
  const parsed = InterviewAnswerSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 })
  }

  try {
    const result = await interviewService.submitAnswer({
      userId: session.userId,
      interviewId: id,
      turnId: parsed.data.turnId,
      answer: parsed.data.answer,
    })
    return NextResponse.json({ data: result })
  } catch (err) {
    return apiError(err)
  }
}
