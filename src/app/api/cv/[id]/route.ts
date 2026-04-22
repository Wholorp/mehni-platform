/**
 * /api/cv/[id]
 *
 * GET    — fetch single CV
 * PUT    — update CV. Accepts the NEW dynamic-sections payload
 *          ({ personal, sections }) used by Edit CV page. Falls back
 *          to the legacy flat payload for older clients.
 * DELETE — remove CV
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { buildCVDoc } from "@/lib/cv-sections"
import type { ApiResponse, CVPersonal, CVSection, ParsedCV, Language, DesignSettings, TemplateId } from "@/types"

const ARABIC_RE = /[\u0600-\u06FF]/
const EMAIL_RE  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function rejectArabic(label: string, value: string | undefined): void {
  if (value && ARABIC_RE.test(value)) {
    throw new Error(`"${label}" contains Arabic characters. All fields must be in English.`)
  }
}

// GET /api/cv/[id]
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const cv = await prisma.cV.findFirst({ where: { id, userId: session.userId } })
  if (!cv) return NextResponse.json({ error: "CV not found" }, { status: 404 })

  return NextResponse.json({ data: cv })
}

// PUT /api/cv/[id]
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const existing = await prisma.cV.findFirst({ where: { id, userId: session.userId } })
  if (!existing) return NextResponse.json({ error: "CV not found" }, { status: 404 })

  let body: unknown
  try { body = await req.json() }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  // ── New dynamic payload: { personal, sections, templateId?, design? } ───
  // Content (personal+sections) and presentation (templateId+design) can be
  // sent together or independently — both persist into parsedContent JSON.
  const dyn = body as {
    personal?: CVPersonal
    sections?: CVSection[]
    templateId?: TemplateId
    design?: DesignSettings
  }
  if (dyn.personal && Array.isArray(dyn.sections)) {
    const personal = dyn.personal
    if (!personal.name?.trim())
      return NextResponse.json({ error: "Full name is required" }, { status: 400 })
    if (personal.email?.trim() && !EMAIL_RE.test(personal.email.trim()))
      return NextResponse.json({ error: "Invalid email format" }, { status: 400 })

    try {
      rejectArabic("Full Name", personal.name)
      rejectArabic("Location",  personal.location)
      rejectArabic("Phone",     personal.phone)
      rejectArabic("Email",     personal.email)
      rejectArabic("LinkedIn",  personal.linkedin)
      for (const s of dyn.sections) {
        rejectArabic("Section title", s.title)
        if (typeof s.content === "string") rejectArabic(`Section "${s.title}"`, s.content)
        // Items are validated loosely — full deep walk would be brittle; the
        // editor already blocks Arabic at input. Spot-check string fields.
        if (Array.isArray(s.items)) {
          for (const it of s.items as Record<string, unknown>[]) {
            for (const v of Object.values(it ?? {})) {
              if (typeof v === "string") rejectArabic(s.title, v)
              else if (Array.isArray(v)) for (const x of v) if (typeof x === "string") rejectArabic(s.title, x)
            }
          }
        }
      }
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : "Validation error" }, { status: 400 })
    }

    const doc = buildCVDoc(personal, dyn.sections, {
      templateId: dyn.templateId,
      design: dyn.design,
    })

    const updated = await prisma.cV.update({
      where: { id },
      data: {
        title: personal.name.trim(),
        parsedContent: doc as unknown as import("@prisma/client").Prisma.InputJsonValue,
      },
    })
    return NextResponse.json({ cvId: updated.id })
  }

  // ── Legacy payload (kept for back-compat with older clients) ────────────
  const legacy = body as {
    fullName: string; location?: string; phone?: string; email?: string; linkedin?: string
    summary?: string
    education: Array<{ startYear?: string; endYear?: string; degree: string; major?: string; university: string; gpa?: string }>
    experience: Array<{ startDate?: string; endDate?: string; isCurrent?: boolean; title: string; company: string; bullets: string[] }>
    courses: Array<{ title: string; provider: string }>
    technicalSkills: string; softSkills: string
    languages: Array<{ language: string; level: string }>
  }

  const { fullName, location, phone, email, linkedin, summary,
          education = [], experience = [], courses = [],
          technicalSkills = "", softSkills = "", languages = [] } = legacy

  if (!fullName?.trim()) return NextResponse.json({ error: "Full name is required" }, { status: 400 })
  if (email?.trim() && !EMAIL_RE.test(email.trim())) return NextResponse.json({ error: "Invalid email format" }, { status: 400 })

  try {
    rejectArabic("Full Name", fullName); rejectArabic("Location", location)
    rejectArabic("Phone", phone); rejectArabic("Email", email)
    rejectArabic("LinkedIn", linkedin); rejectArabic("Professional Summary", summary)
    rejectArabic("Technical Skills", technicalSkills); rejectArabic("Soft Skills", softSkills)
    for (const e of education) { rejectArabic("Degree", e.degree); rejectArabic("Major", e.major); rejectArabic("University", e.university) }
    for (const e of experience) { rejectArabic("Job Title", e.title); rejectArabic("Company", e.company); for (const b of e.bullets) rejectArabic("Bullet", b) }
    for (const c of courses) { rejectArabic("Course Title", c.title); rejectArabic("Provider", c.provider) }
    for (const l of languages) rejectArabic("Language", l.language)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Validation error" }, { status: 400 })
  }

  const techList = technicalSkills.split(",").map((s) => s.trim()).filter(Boolean)
  const softList = softSkills.split(",").map((s) => s.trim()).filter(Boolean)
  const certList = courses.filter((c) => c.title?.trim())
    .map((c) => c.provider?.trim() ? `${c.title.trim()} – ${c.provider.trim()}` : c.title.trim())

  const parsedContent: ParsedCV = {
    name: fullName.trim(),
    email: email?.trim() || undefined,
    phone: phone?.trim() || undefined,
    location: location?.trim() || undefined,
    linkedin: linkedin?.trim() || undefined,
    summary: summary?.trim() || undefined,
    experience: experience.map((exp) => ({
      title: exp.title.trim(), company: exp.company.trim(),
      startDate: exp.startDate?.trim() || "",
      endDate: exp.isCurrent ? undefined : exp.endDate?.trim() || undefined,
      isCurrent: exp.isCurrent ?? false,
      bullets: exp.bullets.map((b) => b.trim()).filter(Boolean),
    })),
    education: education.map((edu) => ({
      degree: edu.degree.trim(), field: edu.major?.trim() || undefined,
      institution: edu.university.trim(),
      startDate: edu.startYear?.trim() || undefined,
      endDate: edu.endYear?.trim() || undefined,
      gpa: edu.gpa?.trim() || undefined,
    })),
    skills: techList, softSkills: softList, certifications: certList,
    languages: languages.filter((l) => l.language?.trim())
      .map((l) => ({ name: l.language.trim(), level: (l.level?.trim() || "intermediate") as Language["level"] })),
  }

  const updated = await prisma.cV.update({
    where: { id },
    data: {
      title: fullName.trim(),
      parsedContent: parsedContent as unknown as import("@prisma/client").Prisma.InputJsonValue,
    },
  })

  return NextResponse.json({ cvId: updated.id })
}

// DELETE /api/cv/[id]
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const cv = await prisma.cV.findFirst({ where: { id, userId: session.userId, deletedAt: null } })
  if (!cv) return NextResponse.json<ApiResponse<null>>({ error: "CV not found" }, { status: 404 })

  await prisma.cV.update({ where: { id }, data: { deletedAt: new Date() } })
  return NextResponse.json<ApiResponse<{ deleted: true }>>({ data: { deleted: true } })
}
