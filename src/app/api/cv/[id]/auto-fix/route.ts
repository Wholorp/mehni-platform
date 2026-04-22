/**
 * POST /api/cv/[id]/auto-fix
 *
 * AI-driven CV content rewrite based on current issues/fixes. Rewrites summary,
 * experience bullets, and skills using Claude (English only). Persists to
 * parsedContent (preserves sections structure), re-scores via rule-based
 * scoringService, and returns the updated CV.
 *
 * Flow: auth → quota(cv_tailor) → load CV → build prompt with issues/fixes →
 * generateWithTool → validate English → merge into CVDoc → re-score → save.
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { checkQuota, trackUsage } from "@/lib/quota"
import { generateWithTool } from "@/lib/claude"
import { scoringService } from "@/services/scoring.service"
import { cvToDoc, buildCVDoc } from "@/lib/cv-sections"
import { normalizeParserArtifacts } from "@/lib/cv-normalize"
import type {
  ApiResponse, CVDoc, CVSection, CVIssue, CVFix,
  WorkExperience, Education, ParsedCV,
} from "@/types"

const ARABIC_RE = /[\u0600-\u06FF]/

interface AutoFixOutput {
  summary?: string
  experienceBullets?: Array<{ index: number; bullets: string[] }>
  changedSummary?: string // short Arabic summary of what was improved (shown in toast)
}

const AUTO_FIX_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description:
        "Rewritten professional summary in English (2-4 sentences). Use ONLY facts present in the original CV (titles, years, domain, named tools, named employers). Do NOT add credentials, skills, metrics, or claims not in the original. Only include this field if the original summary is weak or missing.",
    },
    experienceBullets: {
      type: "array",
      description:
        "Rewritten bullets for specific experience entries. Only include entries whose bullets need improvement. Rewrite rules are STRICT — see the prompt.",
      items: {
        type: "object",
        properties: {
          index: { type: "number", description: "Zero-based index of experience entry." },
          bullets: {
            type: "array",
            items: { type: "string" },
            description:
              "Full rewritten bullet list for this role (replaces old bullets). Each bullet must be derivable from the ORIGINAL bullet — same facts, stronger wording.",
          },
        },
        required: ["index", "bullets"],
      },
    },
    changedSummary: {
      type: "string",
      description:
        "ONE short Arabic sentence summarizing what was improved (for user toast). Example: 'حسّنت الملخص و ٣ مهام في قسم الخبرة'.",
    },
  },
}

function containsArabic(text: string): boolean {
  return ARABIC_RE.test(text)
}

function sanitizeStringList(list: unknown): string[] | null {
  if (!Array.isArray(list)) return null
  const cleaned: string[] = []
  for (const item of list) {
    if (typeof item !== "string") continue
    const t = item.trim()
    if (!t) continue
    if (containsArabic(t)) return null // reject — CV content is English-only
    cleaned.push(t)
  }
  return cleaned
}

/**
 * Honesty guard — detects bullets with numbers the original didn't have.
 * If a rewritten bullet has a digit-bearing metric and the original bullet
 * for that index had no digits, return true (bullet is fabricated).
 */
function hasFabricatedNumber(newBullet: string, originalBullets: string[]): boolean {
  const DIGIT_RE = /\d/
  if (!DIGIT_RE.test(newBullet)) return false
  // If ANY original bullet in the role has digits, allow — AI may have
  // carried a real number across bullets during consolidation.
  return !originalBullets.some((b) => DIGIT_RE.test(b))
}

function buildPrompt(doc: CVDoc, issues: CVIssue[], fixes: CVFix[]): string {
  const summary = doc.summary?.trim() || "(missing)"
  const experience = (doc.experience ?? []).map((exp, i) => {
    const bullets = exp.bullets.map((b) => `  - ${b}`).join("\n") || "  (no bullets)"
    return `[${i}] ${exp.title} @ ${exp.company} (${exp.startDate ?? "?"} – ${exp.isCurrent ? "present" : exp.endDate ?? "?"})\n${bullets}`
  }).join("\n\n") || "(no experience)"

  const skills = (doc.skills ?? []).join(", ") || "(none)"
  const softSkills = (doc.softSkills ?? []).join(", ") || "(none)"

  const issueList = issues.map((x, i) => `${i + 1}. [${x.severity}] ${x.messageAr ?? x.message}`).join("\n") || "(none)"
  const fixList = fixes.map((x, i) => `${i + 1}. (+${x.impact}) ${x.fixAr ?? x.fix}`).join("\n") || "(none)"

  return `You are a senior CV editor for the Saudi job market. Rewrite weak parts of this CV HONESTLY based on the identified issues. Output must be in ENGLISH only — the CV is English-only.

ABSOLUTE HONESTY RULES (CRITICAL — violating any of these ruins the user's trust):
1. DO NOT invent numbers, percentages, KPIs, or metrics. If a bullet has no number in the original, the rewrite must have no number either. NO placeholders like "X", "Y%", "Z" — leave the bullet unquantified.
2. DO NOT invent skills, tools, technologies, frameworks, or platforms. You may only use skills/tools that appear explicitly in the original CV (summary, bullets, or skills list).
3. DO NOT invent certifications, clients, employers, job titles, or dates.
4. DO NOT add leadership, team size, budget, scope, or scale claims unless the original bullet already states them.
5. If a bullet is vague but has no facts to strengthen honestly, REWORD it (better verb, tighter phrasing) — do not fabricate details.

Rewriting style (stay honest while applying these):
- Start each bullet with a past-tense strong action verb (Managed, Led, Delivered, Coordinated, Resolved, Prepared, Reviewed, Processed, Supported — NOT "Handle/Responsible for/Duties included").
- Keep every factual claim traceable to the original bullet.
- Keep bullets concise (1 line, <25 words).
- Drop vague filler ("various tasks", "other duties"). Keep only what's concrete.
- Only rewrite entries that need fixing. Leave strong content unchanged.

IMPORTANT: DO NOT touch skills. The tool does not accept skill changes. If you think skills are missing, mention it in changedSummary but do not rewrite the skills list.

Current CV state:

## Summary
${summary}

## Experience
${experience}

## Technical Skills
${skills}

## Soft Skills
${softSkills}

## Identified Issues (in Arabic)
${issueList}

## Suggested Fixes (in Arabic)
${fixList}

Return a tool call with only the fields you want to change. Use experienceBullets ONLY for entries that need rewriting — include the FULL new bullet list for that entry (it replaces the old one). The changedSummary should be ONE short Arabic sentence.`
}

// POST /api/cv/[id]/auto-fix
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await params

  const quota = await checkQuota(session.userId, "cv_tailor")
  if (!quota.allowed) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "تجاوزت حد التحسين الشهري — يرجى ترقية الباقة" },
      { status: 402 }
    )
  }

  const cv = await prisma.cV.findFirst({
    where: { id, userId: session.userId, deletedAt: null },
  })
  if (!cv) {
    return NextResponse.json<ApiResponse<null>>({ error: "CV not found" }, { status: 404 })
  }
  if (!cv.parsedContent) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "السيرة لم تُحلَّل بعد — شغّل التحليل أولاً" },
      { status: 400 }
    )
  }

  const rawDoc = cvToDoc(cv.parsedContent as unknown as ParsedCV)
  const issues = (cv.issues as unknown as CVIssue[]) ?? []
  const fixes = (cv.fixes as unknown as CVFix[]) ?? []

  // Step 0: deterministic parser-artifact cleanup BEFORE Claude sees the CV.
  // This way the AI works on clean data, and any leaked bullets merged back
  // into experience are visible to the AI during its rewrite decisions.
  const preFixed = normalizeParserArtifacts(rawDoc.experience ?? [], rawDoc.education ?? [])
  const doc: CVDoc = {
    ...rawDoc,
    experience: preFixed.experience,
    education: preFixed.education,
  }

  if (issues.length === 0 && fixes.length === 0 && !preFixed.changed) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "لا توجد مشكلات واضحة للإصلاح — سيرتك في وضع جيد" },
      { status: 400 }
    )
  }

  const result = await generateWithTool<AutoFixOutput>(
    buildPrompt(doc, issues, fixes),
    "rewrite_cv_weak_parts",
    "Rewrite weak parts of a CV (summary, bullets, skills) based on identified issues.",
    AUTO_FIX_SCHEMA,
    { maxTokens: 3000, timeoutMs: 45_000 }
  )

  if (!result) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "تعذّر الاتصال بالذكاء الاصطناعي — حاول لاحقاً" },
      { status: 503 }
    )
  }

  // ── Apply output to CVDoc sections (English-only validation inline) ─────
  // Start from the normalized doc — sections carry the cleaned experience/education.
  const newSections: CVSection[] = (doc.sections ?? []).map((s) => {
    if (s.type === "experience") return { ...s, items: doc.experience ?? [] }
    if (s.type === "education")  return { ...s, items: doc.education  ?? [] }
    return { ...s }
  })

  let summaryChanged = false
  let bulletsChangedCount = 0
  const parserArtifactsFixed = preFixed.changed

  if (typeof result.summary === "string" && result.summary.trim()) {
    if (containsArabic(result.summary)) {
      return NextResponse.json<ApiResponse<null>>(
        { error: "AI returned Arabic content — rejected. Try again." },
        { status: 502 }
      )
    }
    const idx = newSections.findIndex((s) => s.type === "summary")
    if (idx >= 0) {
      newSections[idx] = { ...newSections[idx], content: result.summary.trim() }
    } else {
      newSections.push({
        id: crypto.randomUUID(),
        type: "summary",
        title: "Professional Summary",
        order: newSections.length,
        visible: true,
        content: result.summary.trim(),
      })
    }
    summaryChanged = true
  }

  if (Array.isArray(result.experienceBullets) && result.experienceBullets.length > 0) {
    const expIdx = newSections.findIndex((s) => s.type === "experience")
    if (expIdx >= 0) {
      const exp = [...((newSections[expIdx].items ?? []) as WorkExperience[])]
      for (const patch of result.experienceBullets) {
        if (typeof patch.index !== "number" || patch.index < 0 || patch.index >= exp.length) continue
        const cleaned = sanitizeStringList(patch.bullets)
        if (!cleaned) {
          return NextResponse.json<ApiResponse<null>>(
            { error: "AI returned Arabic bullets — rejected. Try again." },
            { status: 502 }
          )
        }
        if (cleaned.length === 0) continue
        // Honesty guard — strip bullets that introduce digits the original didn't have.
        const originalBullets = exp[patch.index].bullets ?? []
        const honest = cleaned.filter((b) => !hasFabricatedNumber(b, originalBullets))
        if (honest.length === 0) continue
        exp[patch.index] = { ...exp[patch.index], bullets: honest }
        bulletsChangedCount += 1
      }
      newSections[expIdx] = { ...newSections[expIdx], items: exp }
    }
  }

  // NOTE: skills/softSkills are intentionally NOT editable via auto-fix.
  // Users must edit skills manually to prevent AI fabrication of capabilities
  // the user does not actually have. See feedback_honest_ai_enhancement.md.

  if (!summaryChanged && bulletsChangedCount === 0 && !parserArtifactsFixed) {
    return NextResponse.json<ApiResponse<null>>(
      { error: "لم يقترح الذكاء الاصطناعي أي تغييرات — السيرة قد تكون في وضع جيد" },
      { status: 200 }
    )
  }

  // ── Persist + re-score ──────────────────────────────────────────────────
  const personal = doc.personal ?? {
    name: doc.name ?? "", email: doc.email, phone: doc.phone,
    location: doc.location, linkedin: doc.linkedin,
  }
  const newDoc = buildCVDoc(personal, newSections, {
    templateId: doc.templateId,
    design: doc.design,
  })

  let scores
  try {
    scores = await scoringService.score(newDoc)
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to re-score"
    return NextResponse.json<ApiResponse<null>>({ error: message }, { status: 500 })
  }

  const updated = await prisma.cV.update({
    where: { id },
    data: {
      parsedContent: newDoc as unknown as import("@prisma/client").Prisma.InputJsonValue,
      atsScore: scores.atsScore,
      structureScore: scores.structureScore,
      contentScore: scores.contentScore,
      keywordScore: scores.keywordScore,
      experienceScore: scores.experienceScore,
      saudiMarketScore: scores.saudiMarketScore,
      overallScore: scores.overallScore,
      issues: scores.issues as object[],
      fixes: scores.fixes as object[],
    },
  })

  await prisma.analysis.create({
    data: {
      cvId: id,
      userId: session.userId,
      type: "CV_ANALYSIS",
      result: { ...scores, autoFix: true } as object,
    },
  })

  await trackUsage(session.userId, "cv_tailor", {
    cvId: id,
    action: "auto_fix",
    summaryChanged,
    bulletsChangedCount,
    parserArtifactsFixed,
  })

  return NextResponse.json<ApiResponse<{ cv: typeof updated; message?: string }>>({
    data: {
      cv: updated,
      message: result.changedSummary?.trim() || "تم تحسين سيرتك",
    },
  })
}
