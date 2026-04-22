/**
 * LinkedIn Profile Parser — deterministic, regex-only.
 *
 * Pasted LinkedIn text has no stable format; we use conservative heuristics
 * to extract sections. When signals are ambiguous we prefer to return null /
 * empty rather than invent content — downstream scoring penalizes absence.
 *
 * NO AI calls here. All output is a pure function of the input string.
 */

import type {
  LinkedInParsedProfile,
  LinkedInExperienceEntry,
  LinkedInEducationEntry,
} from "@/types"

// ─── Section heading detection (EN + AR) ─────────────────────────────────────

const HEADING_PATTERNS = {
  about: /^(about|summary|نبذة|ملخص)\s*$/im,
  experience: /^(experience|work experience|الخبرة|الخبرات|خبرة العمل)\s*$/im,
  education: /^(education|التعليم|المؤهلات)\s*$/im,
  skills: /^(skills|top skills|المهارات)\s*$/im,
  certifications: /^(licenses & certifications|certifications|الشهادات|التراخيص)\s*$/im,
  languages: /^(languages|اللغات)\s*$/im,
  recommendations: /^(recommendations|التوصيات)\s*$/im,
  featured: /^(featured|مميز|مُميّز)\s*$/im,
  contact: /^(contact|contact info|معلومات الاتصال|التواصل)\s*$/im,
}

// ─── Metric detection (mirrors CV scorer) ────────────────────────────────────

const METRIC_REGEX =
  /(\$\s?\d|\d+\s?(%|percent|بالمئة|٪)|\d+\s?(users?|customers?|clients?|people|team|مستخدم|عميل|شخص)|\d+x|\b\d{2,}\b|\d+\s?(ms|hours?|hrs?|days?|weeks?|months?|years?|ساعة|يوم|أسبوع|شهر|سنة))/i

// ─── Domain detection (lightweight) ──────────────────────────────────────────

const DOMAIN_KEYWORDS: Record<string, string[]> = {
  software: ["software", "developer", "engineer", "backend", "frontend", "full stack", "مطور", "مهندس برمجيات"],
  data: ["data scientist", "data analyst", "machine learning", "ai", "analytics", "تحليل البيانات"],
  marketing: ["marketing", "seo", "growth", "brand", "تسويق"],
  finance: ["finance", "accountant", "cfa", "banking", "مالية", "محاسب"],
  hr: ["human resources", "hr", "recruiter", "موارد بشرية"],
  design: ["designer", "ux", "ui", "product design", "مصمم"],
  sales: ["sales", "business development", "account executive", "مبيعات"],
}

function detectDomain(text: string): string {
  const t = text.toLowerCase()
  let best = "generic"
  let bestScore = 0
  for (const [domain, kws] of Object.entries(DOMAIN_KEYWORDS)) {
    const score = kws.reduce((s, k) => s + (t.includes(k) ? 1 : 0), 0)
    if (score > bestScore) {
      best = domain
      bestScore = score
    }
  }
  return best
}

// ─── Section splitter ────────────────────────────────────────────────────────

interface Sections {
  headline: string | null
  about: string | null
  experience: string | null
  education: string | null
  skills: string | null
  certifications: string | null
  languages: string | null
  recommendations: string | null
  featured: string | null
  contact: string | null
}

function splitSections(text: string): Sections {
  const lines = text.split(/\r?\n/)
  const out: Sections = {
    headline: null,
    about: null,
    experience: null,
    education: null,
    skills: null,
    certifications: null,
    languages: null,
    recommendations: null,
    featured: null,
    contact: null,
  }

  // Headline heuristic: first non-empty meaningful line(s) before first known heading.
  let firstHeadingIdx = lines.length
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l) continue
    if (Object.values(HEADING_PATTERNS).some((p) => p.test(l))) {
      firstHeadingIdx = i
      break
    }
  }
  const preamble = lines.slice(0, firstHeadingIdx).map((l) => l.trim()).filter(Boolean)
  // Name is usually line 1; headline usually line 2 (or the longest short line).
  if (preamble.length >= 2) {
    out.headline = preamble[1].slice(0, 220)
  } else if (preamble.length === 1) {
    out.headline = preamble[0].slice(0, 220)
  }

  // Walk headings; capture blocks until next heading.
  type Marker = { key: keyof Sections; idx: number }
  const markers: Marker[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l) continue
    for (const [key, pat] of Object.entries(HEADING_PATTERNS)) {
      if (pat.test(l)) {
        markers.push({ key: key as keyof Sections, idx: i })
        break
      }
    }
  }

  for (let m = 0; m < markers.length; m++) {
    const start = markers[m].idx + 1
    const end = m + 1 < markers.length ? markers[m + 1].idx : lines.length
    const block = lines.slice(start, end).join("\n").trim()
    if (block) out[markers[m].key] = block
  }

  return out
}

// ─── Experience parser ───────────────────────────────────────────────────────

const DATE_LINE =
  /((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر)[a-z]*\.?\s?\d{4})|(\d{4}\s?[-–]\s?(\d{4}|present|current|الآن|حالياً))|(present|الحاضر|حالياً)/i

function parseExperience(block: string | null): LinkedInExperienceEntry[] {
  if (!block) return []
  // Split on blank lines OR date-bearing lines as entry boundaries.
  const chunks = block.split(/\n\s*\n+/).map((c) => c.trim()).filter(Boolean)
  const entries: LinkedInExperienceEntry[] = []

  for (const chunk of chunks) {
    const lines = chunk.split(/\n/).map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0) continue

    const title = lines[0]?.slice(0, 200) ?? null
    const company =
      lines
        .slice(1)
        .find((l) => !DATE_LINE.test(l) && l.length < 120 && !l.startsWith("•") && !l.startsWith("-"))
        ?.slice(0, 200) ?? null
    const dates = lines.find((l) => DATE_LINE.test(l)) ?? null
    const bullets = lines.filter((l) => /^[•\-\*]/.test(l))
    const description = lines.slice(1).join(" ")
    const hasMetric = METRIC_REGEX.test(chunk)

    entries.push({
      title,
      company,
      dates,
      description,
      bulletCount: bullets.length,
      hasMetric,
    })
  }

  return entries
}

// ─── Education parser ────────────────────────────────────────────────────────

function parseEducation(block: string | null): LinkedInEducationEntry[] {
  if (!block) return []
  const chunks = block.split(/\n\s*\n+/).map((c) => c.trim()).filter(Boolean)
  return chunks.map((chunk) => {
    const lines = chunk.split(/\n/).map((l) => l.trim()).filter(Boolean)
    return {
      institution: lines[0]?.slice(0, 200) ?? null,
      degree: lines[1]?.slice(0, 200) ?? null,
      dates: lines.find((l) => DATE_LINE.test(l)) ?? null,
    }
  })
}

// ─── Skills parser ───────────────────────────────────────────────────────────

function parseSkills(block: string | null): string[] {
  if (!block) return []
  // LinkedIn lists skills one per line or comma-separated.
  const raw = block
    .split(/\n|,|•/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.length < 80)
  // Dedupe case-insensitive.
  const seen = new Set<string>()
  const out: string[] = []
  for (const s of raw) {
    const k = s.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(s)
  }
  return out
}

// ─── List parser (for certifications/languages) ──────────────────────────────

function parseList(block: string | null, max = 50): string[] {
  if (!block) return []
  return block
    .split(/\n/)
    .map((s) => s.replace(/^[•\-\*]\s*/, "").trim())
    .filter((s) => s.length > 1 && s.length < 200)
    .slice(0, max)
}

// ─── Contact detection ───────────────────────────────────────────────────────

const EMAIL_REGEX = /[\w.+-]+@[\w-]+\.[\w.-]+/
const PHONE_REGEX = /(\+?\d[\d\s\-().]{7,}\d)/

// ─── Public API ──────────────────────────────────────────────────────────────

export function parseLinkedInText(text: string): LinkedInParsedProfile {
  const normalized = text.replace(/\r/g, "").trim()
  const sections = splitSections(normalized)

  const experience = parseExperience(sections.experience)
  const education = parseEducation(sections.education)
  const skills = parseSkills(sections.skills)
  const certifications = parseList(sections.certifications)
  const languages = parseList(sections.languages)

  const hasRecommendations = !!sections.recommendations
  const hasFeatured = !!sections.featured
  const hasContact =
    !!sections.contact || EMAIL_REGEX.test(normalized) || PHONE_REGEX.test(normalized)

  return {
    headline: sections.headline,
    about: sections.about,
    experience,
    skills,
    education,
    certifications,
    languages,
    hasRecommendations,
    hasFeatured,
    hasContact,
    domain: detectDomain(normalized),
  }
}
