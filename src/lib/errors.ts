import { NextResponse } from "next/server"
import { ZodError } from "zod"
import { logger } from "@/lib/logger"

export class AppError extends Error {
  status: number
  code: string
  constructor(message: string, opts: { status?: number; code?: string } = {}) {
    super(message)
    this.status = opts.status ?? 400
    this.code = opts.code ?? "APP_ERROR"
  }
}

export class NotFoundError extends AppError {
  constructor(msg = "Not found") { super(msg, { status: 404, code: "NOT_FOUND" }) }
}

export class UnauthorizedError extends AppError {
  constructor(msg = "Unauthorized") { super(msg, { status: 401, code: "UNAUTHORIZED" }) }
}

export class ValidationError extends AppError {
  constructor(msg = "Invalid input") { super(msg, { status: 400, code: "VALIDATION" }) }
}

export class ForbiddenError extends AppError {
  constructor(msg = "Forbidden") { super(msg, { status: 403, code: "FORBIDDEN" }) }
}

export class QuotaExceededError extends AppError {
  constructor(msg = "تجاوزت حد الاستخدام — يرجى ترقية الباقة") { super(msg, { status: 402, code: "QUOTA_EXCEEDED" }) }
}

export function toApiError(err: unknown): { status: number; body: { error: string; code?: string } } {
  if (err instanceof ZodError) {
    return { status: 400, body: { error: err.issues[0]?.message ?? "Invalid input", code: "VALIDATION" } }
  }
  if (err instanceof AppError) {
    return { status: err.status, body: { error: err.message, code: err.code } }
  }
  if (err instanceof Error) {
    logger.error("Unhandled error", { error: err.message, stack: err.stack })
  }
  return { status: 500, body: { error: "Internal server error", code: "INTERNAL" } }
}

export function apiError(err: unknown) {
  const { status, body } = toApiError(err)
  return NextResponse.json(body, { status })
}
