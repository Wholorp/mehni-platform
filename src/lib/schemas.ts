import { z } from "zod"

export const InterviewStartSchema = z.object({
  language: z.enum(["ar", "en"]).default("ar"),
  level: z.enum(["fresh", "junior", "mid", "senior"]).default("junior"),
  mode: z.enum(["PRACTICE", "EXAM"]).default("PRACTICE"),
  targetRole: z.string().max(120).nullable().optional(),
  cvId: z.string().cuid().nullable().optional(),
})

export const InterviewAnswerSchema = z.object({
  turnId: z.string().cuid(),
  answer: z.string().max(5000),
})

export const InterviewRetrySchema = z.object({
  turnId: z.string().cuid(),
})

export const RegisterSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().max(100).optional(),
})

export const ForgotPasswordSchema = z.object({
  email: z.string().email().max(254),
})

export const ResetPasswordSchema = z.object({
  token: z.string().min(10).max(200),
  password: z.string().min(8).max(128),
})

export type InterviewStartInput = z.infer<typeof InterviewStartSchema>
export type InterviewAnswerInput = z.infer<typeof InterviewAnswerSchema>
