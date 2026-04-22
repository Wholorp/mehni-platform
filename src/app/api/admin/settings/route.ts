import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { logAdminAction } from "@/lib/audit"
import { z } from "zod"

const ALLOWED_KEYS = [
  "telr_store_id",
  "telr_auth_key",
  "telr_test_mode",
  "telr_webhook_secret",
  "resend_api_key",
  "email_from",
]

export async function GET() {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const settings = await prisma.systemSetting.findMany()
  const masked = settings.map((s) => ({
    key: s.key,
    value: s.key.includes("key") || s.key.includes("secret")
      ? s.value ? "••••" + s.value.slice(-4) : ""
      : s.value,
    updatedAt: s.updatedAt,
  }))

  return NextResponse.json({ data: masked })
}

const UpdateSchema = z.object({
  key: z.string(),
  value: z.string(),
})

export async function PUT(req: NextRequest) {
  const session = await getServerSession()
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  const parsed = UpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 })

  const { key, value } = parsed.data
  if (!ALLOWED_KEYS.includes(key)) {
    return NextResponse.json({ error: "Setting not allowed" }, { status: 400 })
  }

  await prisma.systemSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  })

  await logAdminAction({
    adminId: session.userId,
    action: "update_setting",
    changes: { key, masked: true },
  })

  return NextResponse.json({ data: { ok: true } })
}
