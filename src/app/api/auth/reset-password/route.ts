import { NextRequest, NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limit"
import { ResetPasswordSchema } from "@/lib/schemas"

function clientKey(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim()
    || req.headers.get("x-real-ip")
    || "unknown"
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(`reset:${clientKey(req)}`, { max: 10, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) return NextResponse.json({ error: "محاولات كثيرة" }, { status: 429 })

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  const parsed = ResetPasswordSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 })
  }
  const { token, password } = parsed.data

  const user = await prisma.user.findUnique({ where: { passwordResetToken: token } })
  if (!user || !user.passwordResetExpires || user.passwordResetExpires < new Date()) {
    return NextResponse.json({ error: "رابط غير صالح أو منتهي" }, { status: 400 })
  }

  const hashed = await hash(password, 12)
  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashed,
      passwordResetToken: null,
      passwordResetExpires: null,
    },
  })
  await prisma.session.deleteMany({ where: { userId: user.id } })

  return NextResponse.json({ data: { message: "تم تغيير كلمة المرور" } })
}
