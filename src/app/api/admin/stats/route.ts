import { NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { prisma } from "@/lib/prisma"

export async function GET() {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
  }

  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

  const [totalUsers, totalCVs, totalAnalyses, newUsersLast7Days, planGroups] =
    await Promise.all([
      prisma.user.count(),
      prisma.cV.count(),
      prisma.analysis.count(),
      prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
      prisma.user.groupBy({ by: ["plan"], _count: { plan: true } }),
    ])

  const planDistribution: Record<string, number> = {}
  for (const g of planGroups) {
    planDistribution[g.plan] = g._count.plan
  }

  return NextResponse.json({
    data: { totalUsers, totalCVs, totalAnalyses, newUsersLast7Days, planDistribution },
  })
}
