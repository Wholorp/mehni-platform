import { NextRequest, NextResponse } from "next/server"
import { randomBytes } from "crypto"
import { prisma } from "@/lib/prisma"
import { rateLimit } from "@/lib/rate-limit"
import { ForgotPasswordSchema } from "@/lib/schemas"

function clientKey(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim()
    || req.headers.get("x-real-ip")
    || "unknown"
}

// Returns same response whether email exists or not (enumeration-safe).
export async function POST(req: NextRequest) {
  const rl = rateLimit(`forgot:${clientKey(req)}`, { max: 5, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) {
    return NextResponse.json({ error: "محاولات كثيرة" }, { status: 429 })
  }

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  const parsed = ForgotPasswordSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "بريد غير صحيح" }, { status: 400 })
  }

  const email = parsed.data.email.toLowerCase().trim()
  const user = await prisma.user.findUnique({ where: { email } })

  if (user) {
    const token = randomBytes(32).toString("hex")
    const expires = new Date(Date.now() + 60 * 60 * 1000) // 1 hour
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetToken: token,
        passwordResetAt: new Date(),
        passwordResetExpires: expires,
      },
    })
    const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/reset-password?token=${token}`

    if (process.env.RESEND_API_KEY) {
      try {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM ?? "مهني <noreply@resend.dev>",
            to: [email],
            subject: "إعادة تعيين كلمة المرور — مهني",
            html: `<div dir="rtl" style="font-family:Tajawal,sans-serif;padding:24px">
              <h2>إعادة تعيين كلمة المرور</h2>
              <p>اضغط على الرابط التالي لإعادة تعيين كلمة المرور:</p>
              <p><a href="${link}" style="background:#2863c3;color:#fff;padding:10px 24px;border-radius:8px;text-decoration:none;display:inline-block">إعادة التعيين</a></p>
              <p style="color:#666;font-size:13px">الرابط صالح لمدة ساعة واحدة.</p>
            </div>`,
          }),
        })
      } catch (err) {
        console.error("[forgot-password] Email send failed:", err)
      }
    } else {
      console.log(`[forgot-password] No RESEND_API_KEY — ${email} → ${link}`)
    }
  }

  return NextResponse.json({
    data: { message: "إذا كان البريد مسجلاً، أُرسل رابط إعادة التعيين" },
  })
}
