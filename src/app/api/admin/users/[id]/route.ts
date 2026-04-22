import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { prisma } from "@/lib/prisma"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
  }

  const { id } = await params

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      nameAr: true,
      email: true,
      plan: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      cvs: {
        select: {
          id: true,
          title: true,
          overallScore: true,
          language: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
      employability: {
        select: {
          score: true,
          cvScore: true,
          linkedinScore: true,
          skillsScore: true,
          certScore: true,
          updatedAt: true,
        },
      },
      linkedinScores: {
        select: {
          id: true,
          url: true,
          score: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      _count: { select: { cvs: true, analyses: true } },
    },
  })

  if (!user) {
    return NextResponse.json({ error: "المستخدم غير موجود" }, { status: 404 })
  }

  return NextResponse.json({ data: user })
}
