import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limit"
import { logAdminAction } from "@/lib/audit"

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
  }

  const rl = rateLimit(`admin:${session.userId}`, { max: 60, windowMs: 60 * 1000 })
  if (!rl.ok) return NextResponse.json({ error: "محاولات كثيرة" }, { status: 429 })

  const { id } = await params
  const body = await req.json().catch(() => ({}))
  const { plan } = body

  if (!plan || !["FREE", "PRO", "ENTERPRISE"].includes(plan)) {
    return NextResponse.json({ error: "خطة غير صالحة" }, { status: 400 })
  }

  const user = await prisma.user.findUnique({ where: { id } })
  if (!user) {
    return NextResponse.json({ error: "المستخدم غير موجود" }, { status: 404 })
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { plan },
    select: { id: true, email: true, plan: true },
  })

  await logAdminAction({
    adminId: session.userId,
    action: "user.plan_updated",
    targetId: id,
    changes: { from: user.plan, to: plan },
  })

  return NextResponse.json({ data: updated })
}
