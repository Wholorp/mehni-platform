/**
 * POST /api/cv/build
 * Form-based CV builder — no AI, no auto-writing.
 * Accepts structured form data, validates English-only, saves to DB.
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import type { ParsedCV, Language } from "@/types"

export const runtime = "nodejs"

const ARABIC_RE = /[\u0600-\u06FF]/
const EMAIL_RE  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function containsArabic(s: string | undefined): boolean {
  return !!s && ARABIC_RE.test(s)
}

function rejectArabic(label: string, value: string | undefined): void {
  if (containsArabic(value)) {
    throw new Error(`"${label}" contains Arabic characters. All fields must be in English.`)
  }
}

interface BuildInput {
  fullName:       string
  location?:      string
  phone?:         string
  email?:         string
  linkedin?:      string
  summary?:       string
  education: Array<{
    startYear?:  string
    endYear?:    string
    degree:      string
    major?:      string
    university:  string
    gpa?:        string
  }>
  experience: Array<{
    startDate?: string
    endDate?:   string
    isCurrent?: boolean
    title:      string
    company:    string
    bullets:    string[]
  }>
  courses: Array<{
    title:    string
    provider: string
  }>
  technicalSkills: string
  softSkills:      string
  languages: Array<{
    language: string
    level:    string
  }>
}

export async function POST(req: NextRequest) {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: BuildInput
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const {
    fullName,
    location,
    phone,
    email,
    linkedin,
    summary,
    education  = [],
    experience = [],
    courses    = [],
    technicalSkills = "",
    softSkills = "",
    languages  = [],
  } = body

  // ── Required fields ──────────────────────────────────────────────────────────
  if (!fullName?.trim()) {
    return NextResponse.json({ error: "Full name is required" }, { status: 400 })
  }

  // ── Email format ─────────────────────────────────────────────────────────────
  if (email?.trim() && !EMAIL_RE.test(email.trim())) {
    return NextResponse.json({ error: "Invalid email format" }, { status: 400 })
  }

  // ── English-only validation ──────────────────────────────────────────────────
  try {
    rejectArabic("Full Name",             fullName)
    rejectArabic("Location",              location)
    rejectArabic("Phone",                 phone)
    rejectArabic("Email",                 email)
    rejectArabic("LinkedIn",              linkedin)
    rejectArabic("Professional Summary",  summary)
    rejectArabic("Technical Skills",      technicalSkills)
    rejectArabic("Soft Skills",           softSkills)

    for (const edu of education) {
      rejectArabic("Degree",     edu.degree)
      rejectArabic("Major",      edu.major)
      rejectArabic("University", edu.university)
    }

    for (const exp of experience) {
      rejectArabic("Job Title", exp.title)
      rejectArabic("Company",   exp.company)
      for (const b of exp.bullets) rejectArabic("Bullet point", b)
    }

    for (const c of courses) {
      rejectArabic("Course Title", c.title)
      rejectArabic("Provider",     c.provider)
    }

    for (const l of languages) {
      rejectArabic("Language", l.language)
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Validation error" },
      { status: 400 }
    )
  }

  // ── Date order validation ─────────────────────────────────────────────────────
  for (const exp of experience) {
    if (exp.startDate && exp.endDate && !exp.isCurrent) {
      if (exp.startDate > exp.endDate) {
        return NextResponse.json(
          { error: `End date must be after start date for "${exp.title}"` },
          { status: 400 }
        )
      }
    }
  }

  // ── Build ParsedCV ───────────────────────────────────────────────────────────
  const techList = technicalSkills.split(",").map((s) => s.trim()).filter(Boolean)
  const softList = softSkills.split(",").map((s) => s.trim()).filter(Boolean)
  const certList = courses
    .filter((c) => c.title?.trim())
    .map((c) => c.provider?.trim() ? `${c.title.trim()} – ${c.provider.trim()}` : c.title.trim())

  const parsedContent: ParsedCV = {
    name:       fullName.trim(),
    email:      email?.trim()    || undefined,
    phone:      phone?.trim()    || undefined,
    location:   location?.trim() || undefined,
    linkedin:   linkedin?.trim() || undefined,
    summary:    summary?.trim()  || undefined,
    experience: experience.map((exp) => ({
      title:    exp.title.trim(),
      company:  exp.company.trim(),
      startDate: exp.startDate?.trim() || "",
      endDate:   exp.isCurrent ? undefined : exp.endDate?.trim() || undefined,
      isCurrent: exp.isCurrent ?? false,
      bullets:   exp.bullets.map((b) => b.trim()).filter(Boolean),
    })),
    education: education.map((edu) => ({
      degree:      edu.degree.trim(),
      field:       edu.major?.trim()      || undefined,
      institution: edu.university.trim(),
      startDate:   edu.startYear?.trim()  || undefined,
      endDate:     edu.endYear?.trim()    || undefined,
      gpa:         edu.gpa?.trim()        || undefined,
    })),
    skills:        techList,
    softSkills:    softList,
    certifications: certList,
    languages: languages
      .filter((l) => l.language?.trim())
      .map((l) => ({
        name:  l.language.trim(),
        level: (l.level?.trim() || "intermediate") as Language["level"],
      })),
  }

  // ── Save to DB ───────────────────────────────────────────────────────────────
  const cv = await prisma.cV.create({
    data: {
      userId:         session.userId,
      title:          fullName.trim(),
      parsedContent:  parsedContent as unknown as import("@prisma/client").Prisma.InputJsonValue,
      isProcessing:   false,
    },
  })

  return NextResponse.json({ cvId: cv.id })
}
