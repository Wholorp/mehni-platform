/**
 * ConferencesService — recommends Saudi conferences/meetings relevant to the
 * user's CV specialty. Pure rule-based lookup, no LLM.
 *
 *   1. Extract user's degree slugs from CV (same DEGREE_NORMALIZATION used by
 *      career-paths service).
 *   2. Query Conference rows whose `specialties[]` overlap with those slugs.
 *   3. Rank: has-cert first, then presence of month+city (planning-ready),
 *      then slug alpha.
 *   4. Fall back to a generic list (top 6 with hasCert=true) if no match,
 *      so the user always sees at least some options.
 */

import { prisma } from "@/lib/prisma"
import type { ParsedCV } from "@/types"

// Mirrors DEGREE_NORMALIZATION in career-paths.service.ts. Keep synced.
const DEGREE_RE: Array<[RegExp, string]> = [
  [/computer\s*science|علوم\s*(?:ال)?حاسب|الحاسب\s*الآلي|cs\b/i, "computer-science"],
  [/software\s*engineering|هندسة\s*(?:ال)?برمجيات|se\b/i, "software-engineering"],
  [/computer\s*engineering|هندسة\s*(?:ال)?حاسب|ce\b/i, "computer-engineering"],
  [/information\s*technology|تقنية\s*(?:ال)?معلومات|\bit\b/i, "information-technology"],
  [/information\s*systems|نظم\s*(?:ال)?معلومات/i, "information-systems"],
  [/cyber\s*security|أمن\s*(?:ال)?(?:سيبراني|معلومات)/i, "cybersecurity"],
  [/data\s*science|علوم\s*(?:ال)?بيانات/i, "data-science"],
  [/industrial\s*engineering|هندسة\s*صناعية/i, "industrial-engineering"],
  [/mechanical\s*engineering|هندسة\s*ميكانيكية/i, "mechanical-engineering"],
  [/electrical\s*engineering|هندسة\s*كهربائية|كهرباء/i, "electrical-engineering"],
  [/electronics\s*engineering|هندسة\s*إلكترونيات/i, "electronics-engineering"],
  [/chemical\s*engineering|هندسة\s*كيميائية/i, "chemical-engineering"],
  [/petroleum\s*engineering|هندسة\s*بترول/i, "petroleum-engineering"],
  [/civil\s*engineering|هندسة\s*مدنية/i, "civil-engineering"],
  [/architecture|عمارة/i, "architecture"],
  [/business\s*administration|إدارة\s*أعمال|mba\b|bba\b/i, "business-administration"],
  [/marketing|تسويق/i, "marketing"],
  [/finance|تمويل|مالية/i, "finance"],
  [/accounting|محاسبة/i, "accounting"],
  [/economics|اقتصاد/i, "economics"],
  [/human\s*resources|موارد\s*بشرية|hr\b/i, "human-resources"],
  [/supply\s*chain|سلسلة\s*(?:ال)?إمداد/i, "supply-chain"],
  [/logistics|لوجستيات/i, "logistics"],
  [/operations\s*management|إدارة\s*(?:ال)?عمليات/i, "operations-management"],
  [/psychology|علم\s*(?:ال)?نفس/i, "psychology"],
  [/sociology|علم\s*(?:ال)?اجتماع/i, "sociology"],
  [/law|قانون|sharia|شريعة/i, "law"],
  [/medicine|طب\s*(?:ال)?بشري/i, "medicine"],
  [/dentistry|dental|طب\s*(?:ال)?أسنان/i, "dentistry"],
  [/pharmacy|صيدلة|pharm\.?d/i, "pharmacy"],
  [/nursing|تمريض/i, "nursing"],
  [/education|تربية|تعليم/i, "education"],
  [/english\s*literature|أدب\s*إنجليزي|english\s*language/i, "english-literature"],
  [/arabic\s*literature|أدب\s*عربي|اللغة\s*العربية/i, "arabic-literature"],
  [/mass\s*communication|إعلام|اتصال\s*جماهيري/i, "mass-communication"],
  [/journalism|صحافة/i, "journalism"],
  [/graphic\s*design|تصميم\s*جرافيك/i, "graphic-design"],
  [/fine\s*arts|فنون\s*جميلة/i, "fine-arts"],
  [/political\s*science|علوم\s*سياسية/i, "political-science"],
  [/international\s*relations|علاقات\s*دولية/i, "international-relations"],
  [/public\s*policy|سياسة\s*عامة/i, "public-policy"],
  [/hospitality|ضيافة/i, "hospitality-management"],
  [/tourism|سياحة/i, "tourism"],
  [/mathematics|رياضيات/i, "mathematics"],
  [/statistics|إحصاء/i, "statistics"],
  [/islamic\s*studies|دراسات\s*إسلامية|شريعة/i, "islamic-studies"],
  [/agriculture|زراع/i, "agriculture"],
  [/real\s*estate|عقار/i, "real-estate"],
  [/sports\s*science|رياض|علوم\s*الحركة|physical\s*education/i, "sports-science"],
]

export interface ConferenceRecommendation {
  id: string
  slug: string
  nameAr: string
  specialties: string[]
  frequency: string
  monthAr: string | null
  city: string | null
  hasCert: boolean
  certType: string | null
  notesAr: string
}

// Narrow cross-domain relations. A supply-chain grad sees logistics/ops
// conferences — NOT generic business-admin ones (those lead to drift into
// tourism/HR/marketing which are irrelevant to their specialty).
// Rule of thumb for adding a related slug: would a hiring manager see both
// as substitutable? If not, omit.
const RELATED_SLUGS: Record<string, string[]> = {
  "supply-chain": ["logistics", "operations-management"],
  "logistics": ["supply-chain", "operations-management"],
  "operations-management": ["supply-chain", "logistics"],
  "cybersecurity": ["information-technology", "computer-science"],
  "data-science": ["statistics", "mathematics", "computer-science"],
  "information-technology": ["information-systems", "computer-science"],
  "software-engineering": ["computer-science", "information-technology"],
  "computer-engineering": ["computer-science", "electrical-engineering"],
  "accounting": ["finance"],
  "finance": ["accounting", "economics"],
  "economics": ["finance"],
  "architecture": ["civil-engineering"],
  "petroleum-engineering": ["chemical-engineering"],
  "hospitality-management": ["tourism"],
  "tourism": ["hospitality-management"],
  "journalism": ["mass-communication"],
  "marketing": ["mass-communication"],
  "psychology": ["education"],
  "education": ["psychology"],
  "islamic-studies": ["law"],
  "law": ["political-science"],
  "real-estate": ["civil-engineering", "architecture"],
  "industrial-engineering": ["mechanical-engineering", "operations-management"],
  "electrical-engineering": ["electronics-engineering"],
  "electronics-engineering": ["electrical-engineering"],
}

function extractSlugs(parsed: ParsedCV | null): string[] {
  if (!parsed) return []
  const primary = new Set<string>()
  for (const e of parsed.education ?? []) {
    for (const candidate of [e.field, e.degree].filter(Boolean) as string[]) {
      for (const [re, slug] of DEGREE_RE) {
        if (re.test(candidate)) primary.add(slug)
      }
    }
  }
  // Expand with related slugs so a supply-chain grad sees ops/business too.
  const expanded = new Set(primary)
  for (const s of primary) {
    for (const related of RELATED_SLUGS[s] ?? []) {
      expanded.add(related)
    }
  }
  return Array.from(expanded)
}

function rank(a: ConferenceRecommendation, b: ConferenceRecommendation): number {
  if (a.hasCert !== b.hasCert) return a.hasCert ? -1 : 1
  const aInfo = (a.monthAr ? 1 : 0) + (a.city ? 1 : 0)
  const bInfo = (b.monthAr ? 1 : 0) + (b.city ? 1 : 0)
  if (bInfo !== aInfo) return bInfo - aInfo
  return a.slug.localeCompare(b.slug)
}

function toRec(row: {
  id: string
  slug: string
  nameAr: string
  specialties: string[]
  frequency: string
  monthAr: string | null
  city: string | null
  hasCert: boolean
  certType: string | null
  notesAr: string
}): ConferenceRecommendation {
  return {
    id: row.id,
    slug: row.slug,
    nameAr: row.nameAr,
    specialties: row.specialties ?? [],
    frequency: row.frequency,
    monthAr: row.monthAr,
    city: row.city,
    hasCert: row.hasCert,
    certType: row.certType,
    notesAr: row.notesAr,
  }
}

export class ConferencesService {
  async relevant(parsed: ParsedCV | null, limit = 6): Promise<ConferenceRecommendation[]> {
    const slugs = extractSlugs(parsed)
    if (slugs.length === 0) return []

    const rows = await prisma.conference.findMany({
      where: { specialties: { hasSome: slugs } },
    })
    // Strict: if nothing matches user's specialty or its direct relatives,
    // show nothing. Better to show an empty state than drag in off-topic
    // conferences the user will rightly flag as irrelevant.
    return rows.map(toRec).sort(rank).slice(0, limit)
  }

  async listBySpecialty(specialty: string): Promise<ConferenceRecommendation[]> {
    const rows = await prisma.conference.findMany({
      where: { specialties: { has: specialty } },
    })
    return rows.map(toRec).sort(rank)
  }

  async listAll(): Promise<ConferenceRecommendation[]> {
    const rows = await prisma.conference.findMany()
    return rows.map(toRec).sort(rank)
  }
}

export const conferencesService = new ConferencesService()
