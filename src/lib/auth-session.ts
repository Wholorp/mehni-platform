/**
 * Server-side session helper.
 * Returns { userId: string } or null — same shape used by all API routes.
 * Drop-in replacement for Clerk's auth() → { userId: clerkId }.
 *
 * API routes already do:
 *   const user = await prisma.user.findUnique({ where: { clerkId } })
 * After migration they do:
 *   const user = await prisma.user.findUnique({ where: { id: session.userId } })
 */

import { auth } from "@/lib/auth"
import type { NextRequest } from "next/server"

export interface ServerSession {
  userId: string
  email: string
  role: string
}

export async function getServerSession(
  _req?: NextRequest
): Promise<ServerSession | null> {
  const session = await auth()
  if (!session?.user?.id) return null
  return {
    userId: session.user.id,
    email: session.user.email ?? "",
    role: session.user.role ?? "USER",
  }
}
