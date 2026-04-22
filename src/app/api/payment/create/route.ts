import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { createOrder, TelrNotConfiguredError } from "@/lib/telr"
import { getServerSession } from "@/lib/auth-session"
import { rateLimit } from "@/lib/rate-limit"
import { logger } from "@/lib/logger"
import { z } from "zod"

const CreatePaymentSchema = z.object({
  plan: z.enum(["PRO", "ENTERPRISE"]),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const rl = rateLimit(`payment:${session.userId}`, { max: 10, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) return NextResponse.json({ error: "محاولات كثيرة" }, { status: 429 })

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  const parsed = CreatePaymentSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: "Invalid plan" }, { status: 400 })

  const { plan } = parsed.data
  const amount = plan === "PRO" ? "49.00" : "99.00"
  const description = plan === "PRO" ? "مهني — باقة احترافي" : "مهني — باقة احترافي+"

  const user = await prisma.user.findUnique({ where: { id: session.userId } })
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })

  const cartId = `mehni-${session.userId}-${Date.now()}`
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""

  const payment = await prisma.payment.create({
    data: {
      userId: session.userId,
      cartId,
      amount: parseFloat(amount),
      currency: "SAR",
      plan,
      status: "pending",
    },
  })

  try {
    const result = await createOrder({
      cartId,
      amount,
      currency: "SAR",
      description,
      customerEmail: user.email,
      customerRef: session.userId,
      returnUrl: `${baseUrl}/api/payment/callback?cartId=${cartId}&status=success`,
      declinedUrl: `${baseUrl}/api/payment/callback?cartId=${cartId}&status=declined`,
      cancelledUrl: `${baseUrl}/api/payment/callback?cartId=${cartId}&status=cancelled`,
    })

    await prisma.payment.update({
      where: { id: payment.id },
      data: { telrOrderRef: result.order.ref },
    })

    return NextResponse.json({
      data: { paymentUrl: result.order.url, orderRef: result.order.ref },
    })
  } catch (err) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: "declined" },
    })
    logger.error("Payment create failed", {
      userId: session.userId,
      cartId,
      error: err instanceof Error ? err.message : String(err),
    })
    if (err instanceof TelrNotConfiguredError) {
      return NextResponse.json(
        { error: "خدمة الدفع غير متاحة حالياً. نعتذر، حاول لاحقاً." },
        { status: 503 },
      )
    }
    return NextResponse.json(
      { error: "تعذّر إنشاء عملية الدفع. حاول مرة أخرى." },
      { status: 500 },
    )
  }
}
