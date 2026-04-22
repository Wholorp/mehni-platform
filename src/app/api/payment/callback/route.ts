import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { checkOrderStatus } from "@/lib/telr"
import { logger } from "@/lib/logger"

export async function GET(req: NextRequest) {
  const cartId = req.nextUrl.searchParams.get("cartId")
  const status = req.nextUrl.searchParams.get("status")
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""

  if (!cartId) return NextResponse.redirect(`${baseUrl}/dashboard`)

  const payment = await prisma.payment.findUnique({ where: { cartId } })
  if (!payment) return NextResponse.redirect(`${baseUrl}/dashboard`)

  if (status === "success" && payment.telrOrderRef) {
    try {
      const result = await checkOrderStatus(payment.telrOrderRef)
      const code = result?.order?.status?.code

      if (code === 3) {
        const now = new Date()
        const periodEnd = new Date(now)
        periodEnd.setMonth(periodEnd.getMonth() + 1)

        await prisma.$transaction([
          prisma.payment.update({
            where: { id: payment.id },
            data: {
              status: "paid",
              telrTranRef: result.order?.transaction?.ref ?? null,
              paidAt: now,
            },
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
        logger.info("Payment successful", { cartId, userId: payment.userId, plan: payment.plan })
        return NextResponse.redirect(`${baseUrl}/dashboard?payment=success`)
      }
    } catch (err) {
      logger.error("Payment verification failed", { cartId, error: String(err) })
    }
  }

  if (status === "cancelled") {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "cancelled" } })
    return NextResponse.redirect(`${baseUrl}/pricing?payment=cancelled`)
  }

  await prisma.payment.update({ where: { id: payment.id }, data: { status: "declined" } })
  return NextResponse.redirect(`${baseUrl}/pricing?payment=declined`)
}
