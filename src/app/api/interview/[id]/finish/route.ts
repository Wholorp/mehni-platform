import { NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { interviewService } from "@/services/interview.service"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@prisma/client"

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await ctx.params
  const interview = await prisma.interview.findFirst({
    where: { id, userId: session.userId },
  })
  if (!interview) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const report = await interviewService.buildFinalReport(id)
  const updated = await prisma.interview.update({
    where: { id },
    data: {
      status: "COMPLETED",
      stage: "DONE",
      finalReport: report as Prisma.InputJsonValue,
    },
    include: { turns: { orderBy: { index: "asc" } } },
  })
  return NextResponse.json({ data: updated })
}
