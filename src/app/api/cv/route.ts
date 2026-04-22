import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cvService } from "@/services/cv.service"
import { getServerSession } from "@/lib/auth-session"
import { validateCvFile, checkContentLength } from "@/lib/file-validation"
import { rateLimit } from "@/lib/rate-limit"
import { checkQuota, trackUsage } from "@/lib/quota"
import type { ApiResponse } from "@/types"

// GET /api/cv — list user's CVs
export async function GET() {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } })
  if (!user) {
    return NextResponse.json<ApiResponse<null>>({ error: "User not found" }, { status: 404 })
  }

  const cvs = await cvService.getCVsByUser(user.id)
  return NextResponse.json<ApiResponse<typeof cvs>>({ data: cvs })
}

// POST /api/cv — upload a CV
export async function POST(req: NextRequest) {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } })
  if (!user) {
    return NextResponse.json<ApiResponse<null>>({ error: "User not found" }, { status: 404 })
  }

  const rl = rateLimit(`cv-upload:${session.userId}`, { max: 20, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) {
    return NextResponse.json<ApiResponse<null>>({ error: "محاولات كثيرة" }, { status: 429 })
  }

  const clCheck = checkContentLength(req.headers)
  if (!clCheck.ok) {
    return NextResponse.json<ApiResponse<null>>({ error: clCheck.error }, { status: 413 })
  }

  const cvQuota = await checkQuota(session.userId, "cv_upload")
  if (!cvQuota.allowed) {
    return NextResponse.json<ApiResponse<null>>(
      { error: `حد السير الذاتية ${cvQuota.limit} — يرجى ترقية الباقة` },
      { status: 402 }
    )
  }

  const formData = await req.formData()
  const file = formData.get("file") as File | null
  const title = (formData.get("title") as string) || "My CV"

  if (!file) {
    return NextResponse.json<ApiResponse<null>>({ error: "No file provided" }, { status: 400 })
  }

  const v = await validateCvFile(file)
  if (!v.ok) {
    return NextResponse.json<ApiResponse<null>>({ error: v.error }, { status: 400 })
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  const cv = await cvService.uploadAndCreate(user.id, buffer, file.name, file.type, title)

  await trackUsage(session.userId, "cv_upload", { cvId: cv.id })

  return NextResponse.json<ApiResponse<typeof cv>>({ data: cv }, { status: 201 })
}
