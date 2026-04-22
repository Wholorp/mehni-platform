import { prisma } from "@/lib/prisma"
import { Prisma } from "@prisma/client"
import { logger } from "@/lib/logger"

export async function logAdminAction(opts: {
  adminId: string
  action: string
  targetId?: string | null
  changes?: Record<string, unknown>
}) {
  try {
    const admin = await prisma.user.findUnique({
      where: { id: opts.adminId },
      select: { role: true },
    })
    if (!admin || admin.role !== "ADMIN") {
      logger.warn("Unauthorized audit attempt", { adminId: opts.adminId, action: opts.action })
      return
    }
    await prisma.auditLog.create({
      data: {
        adminId: opts.adminId,
        action: opts.action,
        targetId: opts.targetId ?? null,
        changes: (opts.changes ?? {}) as Prisma.InputJsonValue,
      },
    })
  } catch (err) {
    logger.error("Audit log failed", { error: String(err), action: opts.action })
  }
}
