/**
 * Edge-safe auth config — no Node.js APIs.
 * Used ONLY by middleware (Edge runtime).
 * The full Credentials provider lives in lib/auth.ts (Node.js runtime).
 */

import type { NextAuthConfig } from "next-auth"

const PROTECTED = [
  /^\/dashboard(\/|$)/,
  /^\/cv(\/|$)/,
  /^\/jobs(\/|$)/,
  /^\/match(\/|$)/,
  /^\/linkedin(\/|$)/,
  /^\/score(\/|$)/,
  /^\/plan(\/|$)/,
  /^\/certifications(\/|$)/,
  /^\/admin(\/|$)/,
  /^\/api\/cv(\/|$)/,
  /^\/api\/job(\/|$)/,
  /^\/api\/match(\/|$)/,
  /^\/api\/linkedin(\/|$)/,
  /^\/api\/score(\/|$)/,
  /^\/api\/recommendations(\/|$)/,
  /^\/api\/files(\/|$)/,
  /^\/api\/admin(\/|$)/,
  /^\/api\/interview(\/|$)/,
  /^\/pricing(\/|$)/,
  /^\/api\/payment(\/|$)/,
]

const ADMIN_ROUTES = [
  /^\/admin(\/|$)/,
  /^\/api\/admin(\/|$)/,
]

export const authConfig = {
  trustHost: true, // running behind nginx/Cloudflare proxy
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 }, // 7 days
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isProtected = PROTECTED.some((r) => r.test(nextUrl.pathname))
      if (!isProtected) return true
      if (!auth?.user) return false

      const isAdminRoute = ADMIN_ROUTES.some((r) => r.test(nextUrl.pathname))
      if (isAdminRoute && auth.user.role !== "ADMIN") {
        return Response.redirect(new URL("/dashboard", nextUrl.origin))
      }

      return true
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.role = user.role ?? "USER"
      }
      return token
    },
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string
      if (token.role) session.user.role = token.role as "ADMIN" | "USER"
      return session
    },
  },
  providers: [], // Providers added in lib/auth.ts — not edge-safe (bcrypt)
} satisfies NextAuthConfig
