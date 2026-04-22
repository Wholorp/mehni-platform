import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { getLimits } from "@/lib/quota"

export async function GET() {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { plan: true },
  })

  const subscription = await prisma.subscription.findFirst({
    where: { userId: session.userId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
  })

  const recentPayments = await prisma.payment.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, amount: true, currency: true, status: true, plan: true, paidAt: true, createdAt: true },
  })

  const plan = user?.plan ?? "FREE"

  return NextResponse.json({
    data: {
      plan,
      limits: getLimits(plan),
      subscription,
      recentPayments,
    },
  })
}
