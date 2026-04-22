import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { prisma } from "@/lib/prisma"

export async function GET(req: NextRequest) {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const search = searchParams.get("search") ?? ""
  const plan = searchParams.get("plan") ?? ""
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10))
  const perPage = 20

  const where: any = {}

  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ]
  }

  if (plan && ["FREE", "PRO", "ENTERPRISE"].includes(plan)) {
    where.plan = plan
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        plan: true,
        role: true,
        createdAt: true,
        _count: { select: { cvs: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    prisma.user.count({ where }),
  ])

  return NextResponse.json({ data: { users, total, page, perPage } })
}
