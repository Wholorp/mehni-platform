/**
 * LinkedIn Rule-Based Scorer — deterministic, zero LLM.
 *
 * This module is the SOURCE OF TRUTH for LinkedIn numeric scoring.
 * Same input → same output, always. Fast (<1ms typical).
 *
 * ┌──────────────────────────┬─────┬──────────────────────────────────────┐
 * │ Category                 │ Max │ Signal                               │
 * ├──────────────────────────┼─────┼──────────────────────────────────────┤
 * │ Headline                 │  20 │ presence, length, keywords, specificity
 * │ About / Summary          │  20 │ presence, length, keywords, outcomes
 * │ Experience               │  25 │ role count, completeness, metrics
 * │ Skills                   │  10 │ unique count, diversity
 * │ Education                │   5 │ presence + detail
 * │ Profile completeness     │  10 │ headline+about+exp+skills+edu+extras
 * │ Saudi / bilingual        │  10 │ Arabic, Saudi cities, KSA companies
 * └──────────────────────────┴─────┴──────────────────────────────────────┘
 *
 * Version bumps invalidate enhancement cache (see linkedin-cache.ts).
 */

import type {
  LinkedInParsedProfile,
  LinkedInSubScores,
  LinkedInIssue,
  LinkedInSuggestion,
} from "@/types"

export const SCORING_VERSION = "linkedin-rb-v1.1-ar"

// ─── Lexicons ────────────────────────────────────────────────────────────────

const GENERIC_HEADLINES = [
  "student",
  "looking for opportunities",
  "open to work",
  "professional",
  "employee",
  "طالب",
  "باحث عن عمل",
]

const VALUE_KEYWORDS = [
  "specialist",
  "expert",
  "lead",
  "senior",
  "certified",
  "award",
  "growth",
  "impact",
  "results",
  "scalable",
  "خبير",
  "قائد",
  "معتمد",
  "أخصائي",
]

const OUTCOME_KEYWORDS = [
  "increased",
  "reduced",
  "improved",
  "delivered",
  "launched",
  "led",
  "built",
  "grew",
  "saved",
  "achieved",
  "حققت",
  "قدت",
  "طورت",
  "رفعت",
  "خفضت",
]

const METRIC_REGEX =
  /(\$\s?\d|\d+\s?(%|percent|٪)|\d+\s?(users?|customers?|people|team|مستخدم|عميل)|\d+x|\b\d{2,}\b)/i

const ARABIC_REGEX = /[\u0600-\u06FF]/

const SAUDI_CITIES = [
  "riyadh",
  "jeddah",
  "dammam",
  "mecca",
  "medina",
  "khobar",
  "الرياض",
  "جدة",
  "الدمام",
  "مكة",
  "المدينة",
  "الخبر",
]

const SAUDI_COMPANIES = [
  "aramco",
  "sabic",
  "stc",
  "saudi telecom",
  "almarai",
  "neom",
  "pif",
  "public investment fund",
  "tadawul",
  "أرامكو",
  "سابك",
  "stc",
  "المراعي",
  "نيوم",
  "صندوق الاستثمارات",
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n))

function containsAny(text: string, list: string[]): boolean {
  const t = text.toLowerCase()
  return list.some((k) => t.includes(k.toLowerCase()))
}

function countMatches(text: string, list: string[]): number {
  const t = text.toLowerCase()
  return list.reduce((n, k) => n + (t.includes(k.toLowerCase()) ? 1 : 0), 0)
}

// ─── Category scorers (each returns {score, issues, suggestions}) ────────────

type CategoryResult = {
  score: number
  issues: LinkedInIssue[]
  suggestions: LinkedInSuggestion[]
}

function scoreHeadline(p: LinkedInParsedProfile): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []

  if (!p.headline) {
    issues.push({
      section: "headline",
      problem: "لا يوجد عنوان مهني — العنوان أهم إشارة يراها المسؤولون عن التوظيف.",
      severity: "critical",
      source: "rule",
    })
    return { score: 0, issues, suggestions }
  }

  let score = 6 // presence base
  const h = p.headline
  const len = h.length

  if (len >= 40 && len <= 180) score += 4
  else if (len < 20) {
    issues.push({
      section: "headline",
      problem: "العنوان المهني قصير جداً — أضف الدور والتخصص والقيمة المقدمة.",
      severity: "high",
      source: "rule",
    })
  }

  if (containsAny(h, GENERIC_HEADLINES) && len < 40) {
    issues.push({
      section: "headline",
      problem: "العنوان المهني عام جداً. حدد تخصصاً أو مجالاً معيّناً.",
      severity: "high",
      source: "rule",
    })
  } else {
    score += 4
  }

  if (containsAny(h, VALUE_KEYWORDS)) score += 3
  if (/\b(engineer|developer|designer|manager|analyst|specialist|consultant|مهندس|مطور|مصمم|محلل)\b/i.test(h))
    score += 3

  return { score: clamp(score, 0, 20), issues, suggestions }
}

function scoreAbout(p: LinkedInParsedProfile): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []

  if (!p.about) {
    issues.push({
      section: "about",
      problem: "قسم \"نبذة\" فارغ — الملفات التي تحتوي على نبذة تحصل على مشاهدات أكثر بنسبة 30%+.",
      severity: "high",
      source: "rule",
    })
    return { score: 0, issues, suggestions }
  }

  let score = 5
  const len = p.about.length

  if (len >= 400) score += 6
  else if (len >= 200) score += 4
  else if (len >= 100) score += 2
  else {
    issues.push({
      section: "about",
      problem: "قسم النبذة قصير جداً (استهدف 400+ حرف).",
      severity: "medium",
      source: "rule",
    })
  }

  const outcomeHits = countMatches(p.about, OUTCOME_KEYWORDS)
  if (outcomeHits >= 3) score += 5
  else if (outcomeHits >= 1) score += 2
  else {
    issues.push({
      section: "about",
      problem: "النبذة تفتقر لأفعال الإنجاز (قُدت / بنيت / طورت / حققت).",
      severity: "medium",
      source: "rule",
    })
  }

  if (METRIC_REGEX.test(p.about)) score += 4
  else {
    suggestions.push({
      section: "about",
      rewrite: "أضف إنجازاً مقاساً واحداً على الأقل (نسبة، عدد مستخدمين، إيرادات، وقت موفّر).",
      reason: "الأرقام تجعل قسم النبذة ملموساً ومقنعاً.",
      source: "rule",
    })
  }

  return { score: clamp(score, 0, 20), issues, suggestions }
}

function scoreExperience(p: LinkedInParsedProfile): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []

  const roles = p.experience
  if (roles.length === 0) {
    issues.push({
      section: "experience",
      problem: "لم يتم رصد أي خبرات عملية.",
      severity: "critical",
      source: "rule",
    })
    return { score: 0, issues, suggestions }
  }

  let score = 0
  score += Math.min(8, roles.length * 3) // up to 8 for role count

  const complete = roles.filter((r) => r.title && r.company && r.dates).length
  score += Math.round((complete / roles.length) * 6) // up to 6 for completeness

  const withBullets = roles.filter((r) => r.bulletCount >= 2).length
  score += Math.min(6, withBullets * 2) // up to 6 for bullets

  const withMetric = roles.filter((r) => r.hasMetric).length
  score += Math.min(5, withMetric * 2) // up to 5 for metrics

  if (withMetric === 0) {
    issues.push({
      section: "experience",
      problem: "لا توجد أي وظيفة تُظهر نتائج قابلة للقياس.",
      severity: "high",
      source: "rule",
    })
  }
  if (roles.length > complete) {
    issues.push({
      section: "experience",
      problem: `${roles.length - complete} وظيفة ينقصها المسمى الوظيفي أو اسم الشركة أو التواريخ.`,
      severity: "medium",
      source: "rule",
    })
  }
  if (withBullets < roles.length) {
    suggestions.push({
      section: "experience",
      rewrite: "أضف 3–5 نقاط لكل وظيفة، كل نقطة تبدأ بفعل إنجاز.",
      reason: "الفقرات المتراصة يصعب تصفحها؛ المسؤول عن التوظيف يقرأ النقاط بسرعة.",
      source: "rule",
    })
  }

  return { score: clamp(score, 0, 25), issues, suggestions }
}

function scoreSkills(p: LinkedInParsedProfile): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []
  const n = p.skills.length

  let score = 0
  if (n >= 25) score = 10
  else if (n >= 15) score = 8
  else if (n >= 10) score = 6
  else if (n >= 5) score = 4
  else score = Math.max(0, n)

  if (n < 10) {
    issues.push({
      section: "skills",
      problem: `عدد المهارات ${n} فقط — LinkedIn يسمح بـ 50؛ استهدف 20 مهارة على الأقل.`,
      severity: n < 5 ? "high" : "medium",
      source: "rule",
    })
  }

  // Simple diversity signal: distinct word stems > 60% of count = good.
  if (n >= 10) {
    const stems = new Set(p.skills.map((s) => s.toLowerCase().slice(0, 4)))
    if (stems.size / n < 0.6) {
      suggestions.push({
        section: "skills",
        rewrite: "وسّع قائمة المهارات خارج أداة واحدة — أضف أدوات مجاورة لمجالك.",
        reason: "قائمة المهارات تبدو محدودة؛ التنوع يزيد ظهورك في بحث الموظفين.",
        source: "rule",
      })
    }
  }

  return { score: clamp(score, 0, 10), issues, suggestions }
}

function scoreEducation(p: LinkedInParsedProfile): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []

  if (p.education.length === 0) {
    issues.push({
      section: "education",
      problem: "لم يتم رصد أي مؤهل تعليمي.",
      severity: "medium",
      source: "rule",
    })
    return { score: 0, issues, suggestions }
  }
  const complete = p.education.filter((e) => e.institution && (e.degree || e.dates)).length
  let score = 2 + Math.round((complete / p.education.length) * 3)
  if (complete < p.education.length) {
    suggestions.push({
      section: "education",
      rewrite: "أكمل الدرجة العلمية والتواريخ لكل مؤهل تعليمي.",
      reason: "أنظمة ATS والمسؤولون عن التوظيف يفلترون حسب الدرجة وسنة التخرج.",
      source: "rule",
    })
  }
  return { score: clamp(score, 0, 5), issues, suggestions }
}

function scoreCompleteness(p: LinkedInParsedProfile): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []

  const flags = [
    !!p.headline,
    !!p.about,
    p.experience.length > 0,
    p.skills.length > 0,
    p.education.length > 0,
    p.hasRecommendations,
    p.hasFeatured,
    p.hasContact,
  ]
  const hits = flags.filter(Boolean).length
  const score = Math.round((hits / flags.length) * 10)

  if (!p.hasRecommendations) {
    suggestions.push({
      section: "recommendations",
      rewrite: "اطلب 2–3 توصيات من مديرين أو زملاء.",
      reason: "الدليل الاجتماعي إشارة ثقة قوية على LinkedIn.",
      source: "rule",
    })
  }
  if (!p.hasFeatured) {
    suggestions.push({
      section: "featured",
      rewrite: "أضف قسم \"مميّز\" مع رابط معرض أعمال أو مقال أو مشروع.",
      reason: "المحتوى المميّز يُرسّخ ملفك الشخصي بأدلة ملموسة.",
      source: "rule",
    })
  }

  return { score: clamp(score, 0, 10), issues, suggestions }
}

function scoreSaudiRelevance(
  p: LinkedInParsedProfile,
  rawText: string
): CategoryResult {
  const issues: LinkedInIssue[] = []
  const suggestions: LinkedInSuggestion[] = []

  let score = 0
  const hasArabic = ARABIC_REGEX.test(rawText)
  const hasEnglish = /[A-Za-z]{10,}/.test(rawText)

  if (hasArabic && hasEnglish) score += 5
  else if (hasArabic || hasEnglish) score += 2

  if (containsAny(rawText, SAUDI_CITIES)) score += 2
  if (containsAny(rawText, SAUDI_COMPANIES)) score += 2
  if (p.languages.some((l) => /arabic|عرب/i.test(l))) score += 1

  // Vision 2030 = bonus only (user requirement: don't hard-require).
  if (/vision\s?2030|رؤية\s?2030/i.test(rawText)) score = Math.min(10, score + 1)

  if (score < 4) {
    suggestions.push({
      section: "saudi",
      rewrite: "أضف حضوراً ثنائي اللغة (عربي + إنجليزي) واذكر السياق السعودي عند الصحة.",
      reason: "المسؤولون عن التوظيف في السعودية يبحثون باللغتين؛ الملفات الثنائية ترتّب أعلى محلياً.",
      source: "rule",
    })
  }

  return { score: clamp(score, 0, 10), issues, suggestions }
}

// ─── Public ──────────────────────────────────────────────────────────────────

export interface LinkedInRuleScore {
  score: number
  subScores: LinkedInSubScores
  issues: LinkedInIssue[]
  suggestions: LinkedInSuggestion[]
  scoringVersion: string
}

export function scoreLinkedInRuleBased(
  rawText: string,
  parsed: LinkedInParsedProfile
): LinkedInRuleScore {
  const h = scoreHeadline(parsed)
  const a = scoreAbout(parsed)
  const e = scoreExperience(parsed)
  const s = scoreSkills(parsed)
  const ed = scoreEducation(parsed)
  const c = scoreCompleteness(parsed)
  const sa = scoreSaudiRelevance(parsed, rawText)

  const subScores: LinkedInSubScores = {
    headline: h.score,
    about: a.score,
    experience: e.score,
    skills: s.score,
    education: ed.score,
    completeness: c.score,
    saudiRelevance: sa.score,
  }
  // Sub-scores already sum to 100 by design. Rounded for safety.
  const total = Math.round(
    subScores.headline +
      subScores.about +
      subScores.experience +
      subScores.skills +
      subScores.education +
      subScores.completeness +
      subScores.saudiRelevance
  )

  return {
    score: clamp(total, 0, 100),
    subScores,
    issues: [...h.issues, ...a.issues, ...e.issues, ...s.issues, ...ed.issues, ...c.issues, ...sa.issues],
    suggestions: [
      ...h.suggestions,
      ...a.suggestions,
      ...e.suggestions,
      ...s.suggestions,
      ...ed.suggestions,
      ...c.suggestions,
      ...sa.suggestions,
    ],
    scoringVersion: SCORING_VERSION,
  }
}

/** Identifies weak sections (below 60% of max) for targeted AI enhancement. */
export function weakSections(sub: LinkedInSubScores): string[] {
  const caps: Record<keyof LinkedInSubScores, number> = {
    headline: 20,
    about: 20,
    experience: 25,
    skills: 10,
    education: 5,
    completeness: 10,
    saudiRelevance: 10,
  }
  const out: string[] = []
  for (const k of Object.keys(caps) as (keyof LinkedInSubScores)[]) {
    if (sub[k] / caps[k] < 0.6) out.push(k)
  }
  return out
}
