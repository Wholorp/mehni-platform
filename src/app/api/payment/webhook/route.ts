import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { logger } from "@/lib/logger"

export async function POST(req: NextRequest) {
  let fields: Record<string, string>
  try {
    const formData = await req.formData()
    fields = Object.fromEntries(
      Array.from(formData.entries()).map(([k, v]) => [k, String(v)])
    )
  } catch {
    return NextResponse.json({ error: "Invalid data" }, { status: 400 })
  }

  const cartId = fields.tran_cartid
  const tranStatus = fields.tran_status
  const tranRef = fields.tran_ref

  if (!cartId) return NextResponse.json({ ok: false }, { status: 400 })

  logger.info("Telr webhook received", { cartId, tranStatus, tranRef })

  const payment = await prisma.payment.findUnique({ where: { cartId } })
  if (!payment) {
    logger.warn("Webhook for unknown cartId", { cartId })
    return new NextResponse("OK", { status: 200 })
  }

  if (tranStatus === "A" && payment.status !== "paid") {
    const now = new Date()
    const periodEnd = new Date(now)
    periodEnd.setMonth(periodEnd.getMonth() + 1)

    await prisma.$transaction([
      prisma.payment.update({
        where: { id: payment.id },
        data: { status: "paid", telrTranRef: tranRef, paidAt: now },
      }),
      prisma.user.update({
        where: { id: payment.userId },
        data: { plan: payment.plan },
      }),
      prisma.subscription.create({
        data: {
          userId: payment.userId,
          plan: payment.plan,
          status: "ACTIVE",
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
      }),
    ])
    logger.info("Webhook: payment confirmed", { cartId, userId: payment.userId })
  }

  return new NextResponse("OK", { status: 200 })
}
