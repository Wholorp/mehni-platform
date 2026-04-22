/**
 * Middleware — Edge runtime (no Node.js APIs).
 * Uses only the edge-safe authConfig (no bcrypt, no Prisma).
 * Route protection is handled via the `authorized` callback.
 */

import NextAuth from "next-auth"
import { authConfig } from "@/auth.config"

export default NextAuth(authConfig).auth

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|css|woff2?|ttf)).*)",
  ],
}
