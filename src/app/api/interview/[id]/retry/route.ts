import { NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { interviewService } from "@/services/interview.service"
import { InterviewRetrySchema } from "@/lib/schemas"
import { apiError } from "@/lib/errors"

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await ctx.params

  let body: unknown
  try { body = await req.json() } catch { body = {} }
  const parsed = InterviewRetrySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "turnId required" }, { status: 400 })
  }

  try {
    await interviewService.retryTurn({
      userId: session.userId,
      interviewId: id,
      turnId: parsed.data.turnId,
    })
    return NextResponse.json({ data: { ok: true } })
  } catch (err) {
    return apiError(err)
  }
}
