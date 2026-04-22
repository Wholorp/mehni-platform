import { NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { interviewService } from "@/services/interview.service"
import { prisma } from "@/lib/prisma"

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await ctx.params
  const data = await interviewService.get(session.userId, id)
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ data })
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await ctx.params
  const existing = await prisma.interview.findFirst({
    where: { id, userId: session.userId },
    select: { id: true },
  })
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })
  await prisma.interview.delete({ where: { id } })
  return NextResponse.json({ data: { deleted: true } })
}
