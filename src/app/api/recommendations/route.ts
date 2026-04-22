import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { generateStructured } from "@/lib/claude"
import type { ApiResponse, CertificationRecommendation, ParsedCV } from "@/types"
import type { Certification } from "@prisma/client"

/**
 * GET /api/recommendations?cvId=<optional>
 *
 * Improved two-step pipeline:
 *  Step 1 — DB: broad fetch (top-by-saudiRelevance + hint-based field)
 *  Step 2 — Claude: reads the FULL CV profile (incl. education + career level)
 *            detects specialisation, ranks best 10, writes personalised Arabic why
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession()
  if (!session) return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })

  const cvId = new URL(req.url).searchParams.get("cvId")

  const cv = cvId
    ? await prisma.cV.findFirst({ where: { id: cvId, userId: session.userId } })
    : await prisma.cV.findFirst({ where: { userId: session.userId }, orderBy: { updatedAt: "desc" } })

  if (!cv?.parsedContent) {
    return NextResponse.json<ApiResponse<CertificationRecommendation[]>>({ data: [] })
  }

  const parsed = cv.parsedContent as unknown as ParsedCV
  const result  = await buildRecommendations(parsed)
  return NextResponse.json<ApiResponse<typeof result>>({ data: result })
}

/** POST — legacy manual skill list */
export async function POST(req: NextRequest) {
  const session = await getServerSession()
  if (!session) return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json() as { skills?: string[]; missingSkills?: string[]; userRole?: string; industry?: string }
  const skills = (body.missingSkills ?? body.skills ?? []).map((s: string) => s.toLowerCase())
  if (skills.length === 0)
    return NextResponse.json<ApiResponse<null>>({ error: "skills array is required" }, { status: 400 })

  const results = await queryCertsForSkills(skills, body.userRole ?? body.industry)
  return NextResponse.json<ApiResponse<typeof results>>({ data: results })
}

// ─── Broad hint (lightweight — no AI) ────────────────────────────────────────
// Only used to widen the DB query, NOT to filter. Claude does the real detection.

const HINT_MAP: Array<{ keywords: string[]; fields: string[] }> = [
  { keywords: ["supply chain","logistics","procurement","warehouse","inventory","scm","cpim","cltd","cscp","cpsm","apics","sourcing","distribution","freight","customs"], fields: ["Management"] },
  { keywords: ["finance","financial","treasury","investment","banking","capital market","cfa","frm","cfp","wealth","portfolio","asset management"], fields: ["Finance","Accounting"] },
  { keywords: ["accounting","accountant","audit","auditor","controller","cpa","cma","cia","acca","ifrs","vat","zakat","tax","bookkeeping"], fields: ["Accounting"] },
  { keywords: ["human resources","hr manager","hr director","hrbp","talent acquisition","recruitment","payroll","cipd","shrm","workforce planning","people operations"], fields: ["HR"] },
  { keywords: ["project manager","project management","pmp","prince2","pmo","scrum master","agile","program manager"], fields: ["ProjectManagement"] },
  { keywords: ["marketing","digital marketing","brand manager","seo","social media","content marketing","advertising","public relations","campaign"], fields: ["Marketing"] },
  { keywords: ["software engineer","software developer","devops","cloud engineer","cybersecurity","network engineer","system administrator","linux","full stack","backend","frontend","mobile developer","computer science","information technology"], fields: ["IT","MIS"] },
  { keywords: ["data analyst","data scientist","data engineer","business intelligence","power bi","tableau","machine learning","artificial intelligence","big data","business analyst","erp","sap"], fields: ["MIS","IT"] },
  { keywords: ["civil engineer","structural engineer","mechanical engineer","electrical engineer","petroleum engineer","process engineer","oil and gas","construction","facility manager","leed","nebosh","hse","safety officer"], fields: ["Engineering"] },
  { keywords: ["quality","six sigma","lean","iso","continuous improvement","total quality","process improvement"], fields: ["Management","Engineering"] },
  { keywords: ["healthcare","medical","clinical","nursing","hospital","pharmacy","patient","health informatics"], fields: ["Healthcare"] },
  { keywords: ["hotel","hospitality","tourism","food and beverage","front office","revenue manager"], fields: ["Hospitality"] },
]

function kwMatches(text: string, kw: string): boolean {
  if (kw.includes(" ")) return text.includes(kw)
  return new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text)
}

/** Quick hint: returns up to 3 probable fields — used only to widen the DB query */
function hintFields(parsed: ParsedCV): string[] {
  // Include education degree/field — the strongest signal
  const allText = [
    ...(parsed.experience ?? []).map((e) => `${e.title} ${e.company}`),
    ...(parsed.skills ?? []),
    ...(parsed.softSkills ?? []),
    ...(parsed.education ?? []).map((e) => `${e.degree ?? ""} ${e.field ?? ""}`),
    parsed.summary ?? "",
  ].join(" ").toLowerCase()

  const scores: Record<string, number> = {}
  for (const { keywords, fields } of HINT_MAP) {
    let hits = 0
    for (const kw of keywords) if (kwMatches(allText, kw)) hits++
    if (hits > 0) {
      for (const f of fields) scores[f] = (scores[f] ?? 0) + hits
    }
  }

  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1])
  if (sorted.length === 0) return []
  const topScore = sorted[0][1]
  return sorted.filter(([, s]) => s >= topScore * 0.4).slice(0, 3).map(([f]) => f)
}

// ─── Step 1: Broad DB candidates ──────────────────────────────────────────────

async function getCandidates(parsed: ParsedCV): Promise<{
  candidates: Certification[]
  owned: string[]
}> {
  const owned = (parsed.certifications ?? []).map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ""))
  const fields = hintFields(parsed)

  // Two parallel queries: field-hinted + broad top-by-relevance
  const [fieldCerts, topCerts] = await Promise.all([
    fields.length > 0
      ? prisma.certification.findMany({
          where: { field: { in: fields } },
          orderBy: { saudiRelevance: "desc" },
          take: 50,
        })
      : ([] as Certification[]),
    prisma.certification.findMany({
      orderBy: { saudiRelevance: "desc" },
      take: 30,
    }),
  ])

  // Merge & deduplicate
  const seen = new Set<string>()
  const merged: Certification[] = []
  for (const c of [...fieldCerts, ...topCerts]) {
    if (!seen.has(c.id)) { seen.add(c.id); merged.push(c) }
  }

  // Filter out certs the user already holds
  const candidates = merged.filter((cert) => {
    const key = cert.name.toLowerCase().replace(/[^a-z0-9]/g, "")
    const aKey = (cert.acronym ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")
    return !owned.some(
      (o) => o === key || (aKey && o === aKey) || key.includes(o) || o.includes(key)
    )
  })

  // Cap at 60 — Claude can handle this without token issues
  return { candidates: candidates.slice(0, 60), owned }
}

// ─── Step 2: Claude reads full CV + all candidates ────────────────────────────

type AiRanking = {
  id: string
  priority: "urgent" | "high" | "medium" | "low"
  why: string
  detectedField?: string
}

async function rankWithAI(parsed: ParsedCV, candidates: Certification[]): Promise<AiRanking[]> {
  // Build a rich CV profile — includes education (strongest signal)
  const educationLines = (parsed.education ?? [])
    .map((e) => `  - ${e.degree}${e.field ? ` in ${e.field}` : ""}, ${e.institution}${e.endDate ? ` (${e.endDate})` : ""}`)
    .join("\n") || "  - غير محدد"

  const expLines = (parsed.experience ?? []).slice(0, 5)
    .map((e) => {
      const dur = e.isCurrent ? `${e.startDate} - الآن` : `${e.startDate} - ${e.endDate ?? ""}`
      return `  - ${e.title} — ${e.company} (${dur})`
    })
    .join("\n") || "  - لا توجد خبرة"

  const skillsList = [...(parsed.skills ?? []), ...(parsed.softSkills ?? [])].slice(0, 20).join(", ") || "لا توجد"
  const ownedList  = (parsed.certifications ?? []).join(", ") || "لا توجد"
  const summary    = parsed.summary ? `\n  "${parsed.summary.slice(0, 200)}"` : ""

  // Estimate career level from years of experience
  const currentYear = new Date().getFullYear()
  const firstYear = (parsed.experience ?? [])
    .map((e) => parseInt(e.startDate))
    .filter((y) => !isNaN(y) && y > 1990)
    .sort((a, b) => a - b)[0]
  const yearsExp = firstYear ? currentYear - firstYear : null
  const careerLevel = yearsExp == null ? "غير محدد"
    : yearsExp < 2 ? "مبتدئ (أقل من سنتين)"
    : yearsExp < 5 ? "متوسط (2-5 سنوات)"
    : yearsExp < 10 ? "خبير (5-10 سنوات)"
    : `متقدم (${yearsExp} سنة+)`

  const certList = candidates.map((c) =>
    `ID:${c.id} | ${c.acronym ? `${c.acronym} — ` : ""}${c.nameAr ?? c.name} | ${c.provider} | مجال:${c.field} | مستوى:${c.level ?? "?"} | أهمية:${c.saudiRelevance}/10 | مهارات:${c.skills.slice(0, 4).join(", ")}`
  ).join("\n")

  const prompt = `
أنت مستشار مهني سعودي متخصص في الشهادات المهنية.

الملف الوظيفي:
التعليم:
${educationLines}

الخبرة:${summary}
${expLines}

مستوى الخبرة: ${careerLevel}
المهارات: ${skillsList}
الشهادات الحالية: ${ownedList}

التعليمات:
من القائمة أدناه، اختر أفضل 10 شهادات مناسبة لهذا الشخص تحديداً، مع مراعاة:
1. التخصص الدراسي والمسيرة المهنية (الأولوية القصوى)
2. مستوى خبرته الحالي — لا تقترح شهادات أعلى بكثير من مستواه
3. الطلب في السوق السعودي ورؤية 2030
4. مسار تطوير منطقي (مبتدئ → متوسط → متقدم)

لكل شهادة اكتب سبباً عربياً محدداً (جملة أو جملتان) يذكر تخصصه أو دوره الفعلي.

أعد JSON array بالضبط:
[{ "id": "...", "priority": "urgent|high|medium|low", "why": "سبب عربي يذكر خلفيته" }]

أولوية الاختيار:
- urgent: الأهم لمجاله، طلب عالي في السوق السعودي
- high: قيمة واضحة لمسيرته
- medium: مفيد للتطور المهني
- low: اختياري

الشهادات المتاحة:
${certList}
`.trim()

  const schema = {
    type: "array",
    items: {
      type: "object",
      properties: {
        id:       { type: "string" },
        priority: { type: "string", enum: ["urgent", "high", "medium", "low"] },
        why:      { type: "string" },
      },
      required: ["id", "priority", "why"],
    },
  }

  return generateStructured<AiRanking[]>(prompt, schema)
}

// ─── Main builder ─────────────────────────────────────────────────────────────

async function buildRecommendations(parsed: ParsedCV): Promise<
  Array<CertificationRecommendation & { acronym?: string; priceSAR?: number; isFree?: boolean; field?: string }>
> {
  const { candidates } = await getCandidates(parsed)
  if (candidates.length === 0) return []

  // AI ranking
  let aiRankings: AiRanking[] = []
  try {
    aiRankings = await rankWithAI(parsed, candidates)
  } catch (err) {
    console.error("AI ranking failed, falling back to DB scoring:", err)
  }

  const certMap = new Map(candidates.map((c) => [c.id, c]))

  // AI succeeded: use AI order + why
  if (aiRankings.length > 0) {
    return aiRankings
      .filter((r) => certMap.has(r.id))
      .map((r) => {
        const cert = certMap.get(r.id)!
        return {
          id:             cert.id,
          name:           cert.name,
          nameAr:         cert.nameAr ?? undefined,
          provider:       cert.provider,
          url:            cert.url ?? undefined,
          why:            r.why,
          impact:         cert.saudiRelevance >= 9 ? 15 : cert.saudiRelevance >= 7 ? 12 : 8,
          priority:       r.priority,
          skills:         cert.skills,
          level:          cert.level,
          saudiRelevance: cert.saudiRelevance,
          acronym:        cert.acronym ?? undefined,
          priceSAR:       cert.priceSAR ?? undefined,
          isFree:         cert.isFree,
          field:          cert.field,
        }
      })
  }

  // Fallback: top candidates by saudiRelevance with generic why
  return candidates.slice(0, 12).map((cert) => ({
    id: cert.id, name: cert.name, nameAr: cert.nameAr ?? undefined,
    provider: cert.provider, url: cert.url ?? undefined,
    why: `شهادة أساسية في مجال ${fieldLabelAr(cert.field)} ومطلوبة في السوق السعودي`,
    impact: 8, priority: cert.saudiRelevance >= 9 ? "urgent" : cert.saudiRelevance >= 7 ? "high" : "medium",
    skills: cert.skills, level: cert.level, saudiRelevance: cert.saudiRelevance,
    acronym: cert.acronym ?? undefined, priceSAR: cert.priceSAR ?? undefined,
    isFree: cert.isFree, field: cert.field,
  }))
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fieldLabelAr(field: string): string {
  const map: Record<string, string> = {
    Management: "إدارة الأعمال", Engineering: "الهندسة",
    IT: "تقنية المعلومات", MIS: "نظم المعلومات",
    Finance: "المالية", Accounting: "المحاسبة",
    HR: "الموارد البشرية", ProjectManagement: "إدارة المشاريع",
    Marketing: "التسويق", Healthcare: "الرعاية الصحية", Hospitality: "الضيافة",
  }
  return map[field] ?? field
}

async function queryCertsForSkills(skillsLower: string[], userRole?: string) {
  let certs = await prisma.certification.findMany({
    where: {
      skills: { hasSome: skillsLower },
      ...(userRole ? { targetRoles: { hasSome: [userRole] } } : {}),
    },
    orderBy: { saudiRelevance: "desc" },
    take: 10,
  })
  if (certs.length === 0) {
    certs = await prisma.certification.findMany({
      where: { skills: { hasSome: skillsLower } },
      orderBy: { saudiRelevance: "desc" },
      take: 10,
    })
  }
  return certs.map((cert) => {
    const matched = cert.skills.filter((s) => skillsLower.includes(s))
    return {
      id: cert.id, name: cert.name, nameAr: cert.nameAr ?? undefined,
      provider: cert.provider, url: cert.url ?? undefined,
      why: matched.length > 0 ? `تغطي: ${matched.join("، ")}` : `شهادة معتمدة في مجال ${fieldLabelAr(cert.field)}`,
      impact: Math.min(15, matched.length * 3 + Math.round(cert.saudiRelevance / 2)),
      priority: cert.saudiRelevance >= 9 ? "urgent" : cert.saudiRelevance >= 7 ? "high"
        : cert.saudiRelevance >= 5 ? "medium" : "low",
      skills: cert.skills, level: cert.level, saudiRelevance: cert.saudiRelevance,
    }
  })
}
