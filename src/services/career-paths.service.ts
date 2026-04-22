/**
 * CareerPathsService v3 (2026-04-15) — DB-driven with AI fallback + caching.
 *
 * Architecture:
 *  1. Extract degree/major/skills/certs/experience from CV.
 *  2. Query CareerPathTemplate where degreeAffinity matches user's degree.
 *  3. Score each template against user's actual evidence.
 *  4. If <3 strong matches AND degree present, augment via AI:
 *       a. Hash(degree+major) → AiPathCache lookup → if hit, reuse.
 *       b. If miss, call Claude with strict tool_use schema → save.
 *  5. Score AI-augmented templates same way.
 *  6. Merge, dedupe, rank, return top 7.
 *
 * Tokens are spent ONCE per unique (degree, major) combination across
 * the entire user base. Subsequent users with same degree pay zero.
 */

import { prisma } from "@/lib/prisma"
import { generateWithTool } from "@/lib/claude"
import { Prisma } from "@prisma/client"
import { createHash } from "crypto"
import type {
  ParsedCV,
  CareerPathRecommendation,
  CareerPathSignal,
} from "@/types"

interface DBSignal {
  source: "skill" | "experience" | "cert" | "degree" | "internship"
  needle: string
  weight: number
  labelAr: string
}

interface DBTemplate {
  slug: string
  nameAr: string
  nameEn: string
  category: string
  degreeAffinity: Record<string, number>
  signals: DBSignal[]
  nextStepsAr: string[]
  saudiEmployers: string[]
  saudiSalaryRange: string | null
  source: "curated" | "ai-generated"
}

const HIDE_THRESHOLD = 30
const VERIFIED_THRESHOLD = 70
const MAX_RESULTS = 7
const MIN_RESULTS_BEFORE_AI = 3
const MIN_DEGREE_AFFINITY = 4       // Path must match user's degree ≥4/10 to show
const STRONG_EXPERIENCE_WEIGHT = 10 // OR user must have a direct role-title match this strong
const DEGREE_AFFINITY_MAX_BONUS = 30 // Max bonus weight from degree match (0-10 → 0-30)

/* ─── Degree normalization ──────────────────────────────────────────────── */
const DEGREE_NORMALIZATION: Array<[RegExp, string]> = [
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
]

function normalizeDegree(raw: string): string | null {
  if (!raw) return null
  const cleaned = raw.toLowerCase().trim()
  for (const [re, slug] of DEGREE_NORMALIZATION) {
    if (re.test(cleaned)) return slug
  }
  return null
}

function findSignalMatch(needle: string, haystacks: string[]): boolean {
  const n = needle.toLowerCase().trim()
  if (!n) return false
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  // Arabic text has no ASCII word boundary — use whitespace/punctuation bounds.
  const re = /[\u0600-\u06FF]/.test(n)
    ? new RegExp(`(^|[\\s،.,؛()\\-])${escaped}([\\s،.,؛()\\-]|$)`)
    : new RegExp(`\\b${escaped}\\b`)
  return haystacks.some((h) => re.test(h.toLowerCase()))
}

// A valid AI-generated needle is a short keyword or phrase (≤3 words, ≤25
// chars). Sentences like "operations or manufacturing supervision" never
// substring-match real CV text and produce zero-match templates.
function isGoodNeedle(needle: string): boolean {
  const n = String(needle ?? "").trim()
  if (n.length === 0 || n.length > 25) return false
  const words = n.split(/\s+/).filter(Boolean)
  return words.length <= 3
}

interface ExperienceSources {
  skill: string[]
  cert: string[]
  degree: string[]
  experience: string[]        // full blobs (title+company+bullets) — used for scoring
  experienceTitles: string[]  // ONLY titles — used for pre-filter pivot check
  internship: string[]
}

function buildSources(parsed: ParsedCV): ExperienceSources {
  const skills = (parsed.skills ?? []).map(String)
  const certs = (parsed.certifications ?? []).map(String)
  const degrees: string[] = []
  for (const e of parsed.education ?? []) {
    if (e.field) degrees.push(e.field)
    if (e.degree) degrees.push(e.degree)
  }
  const experience: string[] = []
  const experienceTitles: string[] = []
  const internships: string[] = []
  for (const x of parsed.experience ?? []) {
    const isIntern = /intern|trainee|تدريب|متدرب|تعاوني/i.test(x.title ?? "")
    const blob = [x.title, x.company, ...(x.bullets ?? [])].filter(Boolean).join(" ")
    experience.push(blob)
    if (x.title) experienceTitles.push(x.title)
    if (isIntern) internships.push(blob)
  }
  return { skill: skills, cert: certs, degree: degrees, experience, experienceTitles, internship: internships }
}

function extractDegreeSlugs(parsed: ParsedCV): string[] {
  const slugs = new Set<string>()
  for (const e of parsed.education ?? []) {
    const candidates = [e.field, e.degree].filter(Boolean) as string[]
    for (const c of candidates) {
      const slug = normalizeDegree(c)
      if (slug) slugs.add(slug)
    }
  }
  return Array.from(slugs)
}

function getMajorString(parsed: ParsedCV): string {
  const fields: string[] = []
  for (const e of parsed.education ?? []) {
    if (e.field) fields.push(e.field)
    if (e.degree) fields.push(e.degree)
  }
  return fields.join(" / ").slice(0, 200) || "(unspecified)"
}

function scoreTemplate(
  template: DBTemplate,
  parsed: ParsedCV,
  userDegreeSlugs: string[]
): CareerPathRecommendation | null {
  const sources = buildSources(parsed)
  const signalsRendered: CareerPathSignal[] = []
  let matchedWeight = 0
  let totalWeight = 0
  let hasExperienceMatch = false
  let hasCertMatch = false
  let matchedSkillCount = 0

  for (const def of template.signals) {
    totalWeight += def.weight
    const matched = findSignalMatch(def.needle, sources[def.source])
    if (matched) {
      matchedWeight += def.weight
      if (def.source === "experience") hasExperienceMatch = true
      if (def.source === "cert") hasCertMatch = true
      if (def.source === "skill") matchedSkillCount += 1
    }
    signalsRendered.push({ label: def.labelAr, weight: def.weight, matched })
  }

  // Degree affinity boost (independent of signals)
  let degreeAffinityScore = 0
  let maxAffinity = 0
  for (const slug of userDegreeSlugs) {
    const aff = template.degreeAffinity[slug] ?? 0
    if (aff > maxAffinity) maxAffinity = aff
  }
  // Translate affinity (0-10) into bonus weight (0-DEGREE_AFFINITY_MAX_BONUS)
  if (maxAffinity > 0) {
    degreeAffinityScore = Math.round((maxAffinity / 10) * DEGREE_AFFINITY_MAX_BONUS)
    matchedWeight += degreeAffinityScore
    totalWeight += DEGREE_AFFINITY_MAX_BONUS
    signalsRendered.push({
      label: `تخصصك مرتبط بهذا الدور (${maxAffinity}/10)`,
      weight: DEGREE_AFFINITY_MAX_BONUS,
      matched: true,
    })
  } else {
    // Penalize: degree doesn't match this path at all
    totalWeight += DEGREE_AFFINITY_MAX_BONUS
    signalsRendered.push({
      label: "تخصصك غير مرتبط مباشرة",
      weight: DEGREE_AFFINITY_MAX_BONUS,
      matched: false,
    })
  }

  const matchPercent = totalWeight === 0 ? 0 : Math.round((matchedWeight / totalWeight) * 100)

  if (matchPercent < HIDE_THRESHOLD) return null

  const isVerified =
    matchPercent >= VERIFIED_THRESHOLD &&
    (hasExperienceMatch || (hasCertMatch && matchedSkillCount >= 2))
  const confidence = isVerified ? "verified" : "build_toward"

  const evidenceFoundAr = signalsRendered
    .filter((s) => s.matched)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5)
    .map((s) => s.label)

  const missingAr = signalsRendered
    .filter((s) => !s.matched && s.weight >= 7)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((s) => s.label)

  let reasonAr: string
  if (isVerified) {
    reasonAr = `لديك ${matchPercent}% من المتطلبات الجوهرية لهذا الدور${
      template.saudiSalaryRange ? ` — راتب مبدئي ${template.saudiSalaryRange}` : ""
    }.`
  } else if (hasExperienceMatch) {
    reasonAr = "لديك خبرة مرتبطة، تحتاج تعزيز الشهادات أو المهارات لرفع فرصك."
  } else if (maxAffinity >= 7) {
    reasonAr = "تخصصك مناسب جداً لهذا الدور — ينقصك بناء مهارات وتدريب لرفع الجاهزية."
  } else {
    reasonAr = "لديك بعض الأدلة الجزئية. خطة التطوير أدناه ترفعك للجاهزية."
  }

  if (template.saudiEmployers.length > 0) {
    evidenceFoundAr.push(`جهات سعودية توظف: ${template.saudiEmployers.slice(0, 3).join("، ")}`)
  }

  return {
    id: template.slug,
    nameAr: template.nameAr,
    nameEn: template.nameEn,
    confidence,
    matchPercent,
    matchedWeight,
    totalWeight,
    reasonAr,
    evidenceFoundAr,
    missingAr,
    nextStepsAr: template.nextStepsAr,
    signals: signalsRendered,
    source: template.source,
  }
}

/* ─── AI augmentation with cache ────────────────────────────────────────── */

function cacheKeyFor(degreeSlug: string, major: string): string {
  return createHash("sha256")
    .update(`${degreeSlug}|${major.toLowerCase().trim()}`)
    .digest("hex")
    .slice(0, 32)
}

const AI_PATH_SCHEMA = {
  type: "object",
  properties: {
    paths: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        properties: {
          slug: { type: "string", description: "kebab-case unique id, e.g. 'biomedical-engineer'" },
          nameAr: { type: "string" },
          nameEn: { type: "string" },
          category: { type: "string", enum: ["engineering", "tech", "business", "health", "finance", "education", "creative", "hospitality", "legal", "logistics"] },
          signals: {
            type: "array",
            minItems: 6,
            maxItems: 12,
            items: {
              type: "object",
              properties: {
                source: { type: "string", enum: ["skill", "experience", "cert"] },
                needle: { type: "string" },
                weight: { type: "integer", minimum: 4, maximum: 14 },
                labelAr: { type: "string" },
              },
              required: ["source", "needle", "weight", "labelAr"],
            },
          },
          nextStepsAr: {
            type: "array",
            minItems: 2,
            maxItems: 4,
            items: { type: "string" },
          },
          saudiEmployers: {
            type: "array",
            minItems: 2,
            maxItems: 7,
            items: { type: "string" },
          },
          saudiSalaryRange: { type: "string", description: "e.g. '8K-15K SAR'" },
        },
        required: ["slug", "nameAr", "nameEn", "category", "signals", "nextStepsAr", "saudiEmployers", "saudiSalaryRange"],
      },
    },
  },
  required: ["paths"],
}

interface AiPathOutput {
  slug: string
  nameAr: string
  nameEn: string
  category: string
  signals: DBSignal[]
  nextStepsAr: string[]
  saudiEmployers: string[]
  saudiSalaryRange: string
}

async function augmentWithAI(
  degreeSlug: string,
  rawMajor: string
): Promise<DBTemplate[]> {
  const key = cacheKeyFor(degreeSlug, rawMajor)

  // 1. Cache lookup
  const cached = await prisma.aiPathCache.findUnique({ where: { cacheKey: key } })
  if (cached) {
    await prisma.aiPathCache.update({
      where: { id: cached.id },
      data: { hitCount: { increment: 1 }, lastUsedAt: new Date() },
    })
    return cached.resultJson as unknown as DBTemplate[]
  }

  // 2. Cache miss — call Claude
  const prompt = `You are a Saudi Arabia job market expert. The candidate has degree:
- Normalized field: ${degreeSlug}
- Raw text: ${rawMajor}

Generate up to 5 REAL, SPECIFIC career paths a Saudi graduate with this degree can realistically pursue.

For each path:
- Use Saudi market context: real employers (Aramco, STC, PIF, SABIC, Almarai, NEOM, ROSHN, banks, hospitals, ministries, retail chains).
- Salary range = realistic ENTRY-level monthly salary in SAR.
- Signals = CRITICAL: each needle must be a SHORT KEYWORD or 2-3 WORD PHRASE that can substring-match a CV. NEVER a sentence. NEVER a description.
  * GOOD needles: "procurement", "sap", "power bi", "cpsm", "supply chain", "negotiation", "warehouse"
  * BAD needles (forbidden): "operations or manufacturing supervision", "CIPS Level 3 or 4 Procurement certification", "KPI tracking and reporting", "port or customs experience"
  * Needles must be ≤3 words and ≤25 characters. Single known acronyms or a bare job title keyword only.
- Weight 4-14 (higher = more decisive evidence).
- Next steps = 2-4 concrete actions to qualify (certifications, internships, projects).
- Output ALL Arabic fields in proper Arabic. Output English names in English.
- DO NOT invent fake companies. DO NOT hallucinate Saudi-specific certifications.

Return paths as JSON via the tool.`

  const result = await generateWithTool<{ paths: AiPathOutput[] }>(
    prompt,
    "emit_career_paths",
    "Emit Saudi-market career paths for a graduate.",
    AI_PATH_SCHEMA,
    { maxTokens: 4000, timeoutMs: 45_000 }
  )

  if (!result || !Array.isArray(result.paths) || result.paths.length === 0) {
    return []
  }

  // 3. Validate — drop paths whose needles are mostly sentences (AI bugbear).
  //    Any path with <4 usable signal needles is unusable for substring match.
  const validated: AiPathOutput[] = []
  for (const p of result.paths) {
    if (!Array.isArray(p.signals)) continue
    const cleanSignals = p.signals.filter((s) => isGoodNeedle(s?.needle))
    if (cleanSignals.length < 4) continue
    validated.push({ ...p, signals: cleanSignals })
  }
  if (validated.length === 0) return []

  // 4. Convert to DBTemplate format and persist
  const templates: DBTemplate[] = validated.map((p) => ({
    slug: p.slug,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    category: p.category,
    degreeAffinity: { [degreeSlug]: 8 }, // Set affinity for the requesting degree
    signals: p.signals,
    nextStepsAr: p.nextStepsAr,
    saudiEmployers: p.saudiEmployers,
    saudiSalaryRange: p.saudiSalaryRange,
    source: "ai-generated",
  }))

  // Persist each new template (upsert — may merge with existing)
  await prisma.$transaction(async (tx) => {
    for (const t of templates) {
      const existing = await tx.careerPathTemplate.findUnique({ where: { slug: t.slug } })
      if (existing) {
        // Merge degreeAffinity to broaden recall
        const merged = {
          ...((existing.degreeAffinity as Record<string, number>) ?? {}),
          ...t.degreeAffinity,
        }
        await tx.careerPathTemplate.update({
          where: { slug: t.slug },
          data: { degreeAffinity: merged as Prisma.InputJsonValue },
        })
      } else {
        await tx.careerPathTemplate.create({
          data: {
            slug: t.slug,
            nameAr: t.nameAr,
            nameEn: t.nameEn,
            category: t.category,
            degreeAffinity: t.degreeAffinity as Prisma.InputJsonValue,
            signals: t.signals as unknown as Prisma.InputJsonValue,
            nextStepsAr: t.nextStepsAr,
            saudiEmployers: t.saudiEmployers,
            saudiSalaryRange: t.saudiSalaryRange,
            source: "ai-generated",
          },
        })
      }
    }
    await tx.aiPathCache.create({
      data: {
        cacheKey: key,
        degree: degreeSlug,
        major: rawMajor.slice(0, 200),
        resultJson: templates as unknown as Prisma.InputJsonValue,
      },
    })
  })

  return templates
}

/* ─── Main service ──────────────────────────────────────────────────────── */

export class CareerPathsService {
  async recommend(parsed: ParsedCV | null | undefined): Promise<CareerPathRecommendation[]> {
    if (!parsed) return []

    const degreeSlugs = extractDegreeSlugs(parsed)

    // 1. Load all curated + ai-generated templates that match user's degrees
    let templates: DBTemplate[]
    try {
      const rows = await prisma.careerPathTemplate.findMany({
        orderBy: { source: "asc" }, // curated first
      })
      templates = rows.map((r) => ({
        slug: r.slug,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        category: r.category,
        degreeAffinity: (r.degreeAffinity as Record<string, number>) ?? {},
        signals: (r.signals as unknown as DBSignal[]) ?? [],
        nextStepsAr: r.nextStepsAr ?? [],
        saudiEmployers: r.saudiEmployers ?? [],
        saudiSalaryRange: r.saudiSalaryRange,
        source: (r.source === "ai-generated" ? "ai-generated" : "curated") as "curated" | "ai-generated",
      }))
    } catch (err) {
      console.error("[career-paths] DB lookup failed", err)
      return []
    }

    // 2. PRE-FILTER: only score paths where the user's degree aligns, OR the user
    //    held an actual job with THIS path's role title. We check experience TITLES
    //    only — bullet-text matches (e.g. "worked with developers") do NOT qualify,
    //    because mentioning a role in a bullet does not mean holding that role.
    const sources = buildSources(parsed)
    const eligible = templates.filter((t) => {
      const maxAffinity = Math.max(
        0,
        ...degreeSlugs.map((s) => t.degreeAffinity[s] ?? 0)
      )
      if (maxAffinity >= MIN_DEGREE_AFFINITY) return true
      const hasRoleTitleMatch = t.signals.some(
        (sig) =>
          sig.source === "experience" &&
          sig.weight >= STRONG_EXPERIENCE_WEIGHT &&
          findSignalMatch(sig.needle, sources.experienceTitles)
      )
      return hasRoleTitleMatch
    })

    // 3. Score everything that passed the filter
    let scored = eligible
      .map((t) => scoreTemplate(t, parsed, degreeSlugs))
      .filter((r): r is CareerPathRecommendation => r !== null)

    // 3. Augment with AI if:
    //    - User has an identified degree
    //    - We have fewer than MIN_RESULTS_BEFORE_AI strong/verified candidates
    const strongCount = scored.filter((s) => s.matchPercent >= 50).length
    if (degreeSlugs.length > 0 && strongCount < MIN_RESULTS_BEFORE_AI) {
      const major = getMajorString(parsed)
      for (const slug of degreeSlugs.slice(0, 1)) {
        try {
          const aiTemplates = await augmentWithAI(slug, major)
          for (const t of aiTemplates) {
            // Skip if already scored
            if (scored.some((s) => s.id === t.slug)) continue
            const rec = scoreTemplate(t, parsed, degreeSlugs)
            if (rec) scored.push(rec)
          }
        } catch (err) {
          console.error("[career-paths] AI augmentation failed", err)
        }
      }
    }

    // 4. Rank: matchPercent desc, verified before build_toward at tie
    scored.sort((a, b) => {
      if (b.matchPercent !== a.matchPercent) return b.matchPercent - a.matchPercent
      if (a.confidence !== b.confidence) return a.confidence === "verified" ? -1 : 1
      return 0
    })

    return scored.slice(0, MAX_RESULTS)
  }
}

export const careerPathsService = new CareerPathsService()
