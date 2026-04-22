/**
 * EmployabilityService — calculates composite employability score.
 *
 * Determinism guarantee (2026-04-17):
 *   Every numeric input to the composite formula below is rule-based.
 *     • cvScore        → CV rule-based scorer (scoring.service.ts)
 *     • linkedinScore  → LinkedIn rule-based scorer (linkedin-scoring.ts),
 *                        persisted on LinkedInAnalysis.score.
 *                        NULL if the user has no fresh LinkedIn analysis.
 *     • skillsScore    → count + category diversity + seniority + languages
 *     • certScore      → formal vs informal weight (FORMAL_CERT_RE)
 *
 *   Composite rescales weights dynamically when linkedinScore is null,
 *   so a user without LinkedIn data is not silently penalised by 25%.
 *   Fresh = LinkedInAnalysis.createdAt within LINKEDIN_MAX_AGE_DAYS AND
 *           score > 0 AND not older than latest CV by > LINKEDIN_MAX_AGE_DAYS.
 */

import { prisma } from "@/lib/prisma"
import { careerPathsService } from "./career-paths.service"
import { scoringService } from "./scoring.service"
import type { EmployabilityResult, Blocker, ImprovementPlan, ParsedCV } from "@/types"

// Recognized professional certifications — formal credentials with exams/accreditation.
// Training courses (Edraak, Riyadah, Elite, Coursera/Udemy completions without exam) do NOT match.
const FORMAL_CERT_RE = /\b(pmp|prince2|capm|pmi[-\s]?acp|scrum\s*master|csm|psm|safe|cspo|itil|togaf|cfa|cpa|cma|acca|cia|frm|cscp|cips|cpim|cltd|cpsm|shrm(?:[-\s]?(?:cp|scp))?|hrci|phr|sphr|cipd|aws\s*(?:certified|cloud|solutions?)|azure\s*(?:certified|administrator|developer|solutions?)|gcp\s*(?:certified|professional)|google\s*(?:cloud|ads|analytics|data\s*analytics)\s*(?:certified|certification|professional)?|oracle\s*certified|cisco\s*certified|ccna|ccnp|ccie|mcsa|mcse|mcitp|comptia\s*(?:a\+|network\+|security\+|cysa\+|pentest\+)|cissp|ceh|cisa|cism|crisc|cgeit|oscp|gpen|gcia|gcih|gsec|six\s*sigma\s*(?:green|black|yellow|white)?\s*belt|lean\s*six\s*sigma|iso\s*\d{4,5}\s*(?:lead\s*auditor|certified)|meta\s*blueprint\s*certified|hubspot\s*(?:inbound|sales|marketing)\s*certified|salesforce\s*certified|tableau\s*(?:desktop\s*)?certified|ielts|toefl|saudi\s*council\s*of\s*engineers|sce\s*member|socpa|scfhs)\b/i

const LINKEDIN_MAX_AGE_DAYS = 180
const DAY_MS = 86_400_000

// Skill-category buckets mirror scoring.service.ts but live here because the
// employability skills sub-score is a coarser signal than CV keyword scoring.
const SKILL_BUCKETS: Record<string, RegExp> = {
  tech: /\b(python|java|javascript|typescript|go|rust|c\+\+|react|vue|angular|node|django|flask|sql|nosql|mongo|postgres|mysql|redis|kafka|aws|azure|gcp|docker|kubernetes|terraform|ansible|git|ci\/cd|jenkins|graphql|rest|api|microservices|html|css|tailwind)\b/i,
  data: /\b(sql|excel|power\s*bi|tableau|looker|etl|airflow|spark|hadoop|snowflake|bigquery|pandas|numpy|scikit|tensorflow|pytorch|r\b|sas|stata|statistics|analytics|visualization|dashboards?)\b/i,
  business: /\b(strategy|kpi|okr|roadmap|stakeholder|negotiation|leadership|project\s*management|agile|scrum|kanban|lean|six\s*sigma|supply\s*chain|procurement|logistics|operations|finance|budget|forecast|accounting|sap|oracle\s*erp|sales|crm|salesforce|hubspot|marketing|seo|sem|content|brand|market\s*research)\b/i,
  hr_soft: /\b(communication|teamwork|problem[-\s]?solving|critical\s*thinking|adaptability|leadership|time\s*management|attention\s*to\s*detail|collaboration|presentation|coaching|mentoring|recruitment|talent|training|hr\s*analytics)\b/i,
  languages: /\b(arabic|english|french|german|spanish|chinese|عربية|إنجليزية|عرب|إنجل)\b/i,
  creative: /\b(figma|sketch|adobe\s*(photoshop|illustrator|xd|premiere|after\s*effects)|ui|ux|wireframe|prototype|branding|typography|design\s*system|motion|video|animation)\b/i,
  trades_health: /\b(nursing|clinical|patient|pharmacy|laboratory|welding|machining|construction|civil|plumbing|electrical\s*wiring|cnc|cad|autocad|revit|bim|solidworks|catia|matlab)\b/i,
}

const SENIORITY_TOKENS = /\b(lead|led|leadership|senior|principal|architect|manager|director|head|owned|owner|scaled|mentored|mentor|supervised|spearheaded|cross[-\s]?functional|stakeholder)\b/i

export class EmployabilityService {
  async calculate(userId: string): Promise<EmployabilityResult> {
    const [latestCV, latestLinkedIn] = await Promise.all([
      prisma.cV.findFirst({
        where: { userId, deletedAt: null, isProcessing: false },
        orderBy: { updatedAt: "desc" },
        select: { id: true, overallScore: true, parsedContent: true, issues: true, updatedAt: true },
      }),
      prisma.linkedInAnalysis.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { score: true, createdAt: true },
      }),
    ])

    const parsedContent = latestCV?.parsedContent as ParsedCV | null

    // Re-score the CV with the current scoring rules, so the composite never
    // uses a stale overallScore computed under older formulas. If parsedContent
    // is missing we fall back to the stored overallScore or 0.
    let cvScore = latestCV?.overallScore ?? 0
    if (latestCV?.id && parsedContent) {
      try {
        const fresh = await scoringService.score(parsedContent)
        cvScore = fresh.overallScore
        await prisma.cV.update({
          where: { id: latestCV.id },
          data: {
            atsScore: fresh.atsScore,
            structureScore: fresh.structureScore,
            contentScore: fresh.contentScore,
            keywordScore: fresh.keywordScore,
            experienceScore: fresh.experienceScore,
            saudiMarketScore: fresh.saudiMarketScore,
            overallScore: fresh.overallScore,
            issues: fresh.issues as object[],
            fixes: fresh.fixes as object[],
          },
        })
      } catch (err) {
        console.error("[employability] CV rescore failed, using stored score", err)
      }
    }

    // LinkedIn sub-score — null unless the user *explicitly* ran a LinkedIn
    // analysis for their current profile. A past analysis tied to a different
    // CV (uploaded before today's CV) is treated as not-applicable, because
    // the user's career story has changed since.
    //
    // Rules for "counts":
    //   (a) analysis exists AND score > 0
    //   (b) analysis.createdAt ≤ LINKEDIN_MAX_AGE_DAYS (absolute freshness)
    //   (c) analysis.createdAt ≥ latestCV.updatedAt - GRACE_MS (it was run
    //       AFTER or near the CV update, not before it)
    //
    // This matches the user's mental model: "if you haven't asked me to
    // paste my LinkedIn for THIS profile, don't give me a LinkedIn score."
    const CV_GRACE_MS = 24 * 60 * 60 * 1000 // 24h grace window
    let linkedinScore: number | null = null
    if (latestLinkedIn && latestLinkedIn.score > 0) {
      const ageDays = (Date.now() - latestLinkedIn.createdAt.getTime()) / DAY_MS
      const newerThanCV = !latestCV ||
        latestLinkedIn.createdAt.getTime() >= latestCV.updatedAt.getTime() - CV_GRACE_MS
      if (ageDays <= LINKEDIN_MAX_AGE_DAYS && newerThanCV) {
        linkedinScore = latestLinkedIn.score
      }
    }

    const skillsScore = scoreSkills(parsedContent)
    const certScore = scoreCerts(parsedContent)

    const careerPaths = await careerPathsService.recommend(parsedContent)

    // Composite — rescale weights when LinkedIn is null (do not silently zero).
    const WEIGHTS = { cv: 0.35, linkedin: 0.25, skills: 0.25, cert: 0.15 }
    const activeWeightSum = WEIGHTS.cv + WEIGHTS.skills + WEIGHTS.cert +
      (linkedinScore !== null ? WEIGHTS.linkedin : 0)
    const weightedSum =
      cvScore * WEIGHTS.cv +
      skillsScore * WEIGHTS.skills +
      certScore * WEIGHTS.cert +
      (linkedinScore !== null ? linkedinScore * WEIGHTS.linkedin : 0)
    const score = Math.round(weightedSum / activeWeightSum)

    const blockers = this.identifyBlockers(cvScore, linkedinScore, skillsScore, certScore)
    const improvementPlan = this.buildPlan(linkedinScore)

    const persistedLinkedin = linkedinScore ?? 0
    await prisma.employabilityScore.upsert({
      where: { userId },
      update: {
        score, cvScore, linkedinScore: persistedLinkedin, skillsScore, certScore,
        blockers: blockers as object[],
        improvementPlan: improvementPlan as object,
        careerPaths: careerPaths as object[],
      },
      create: {
        userId, score, cvScore, linkedinScore: persistedLinkedin, skillsScore, certScore,
        blockers: blockers as object[],
        improvementPlan: improvementPlan as object,
        careerPaths: careerPaths as object[],
      },
    })

    return {
      score, cvScore, linkedinScore, skillsScore, certScore,
      blockers, improvementPlan, careerPaths,
    }
  }

  private identifyBlockers(
    cvScore: number,
    linkedinScore: number | null,
    skillsScore: number,
    certScore: number
  ): Blocker[] {
    const blockers: Blocker[] = []

    if (cvScore === 0) {
      blockers.push({
        title: "لا توجد سيرة ذاتية محللة",
        description: "ارفع سيرتك الذاتية وحللها لفتح التقييم الكامل",
        impact: "high",
        fix: "ارفع سيرتك الذاتية من قسم السيرة الذاتية",
      })
    } else if (cvScore < 50) {
      blockers.push({
        title: "درجة سيرة ذاتية منخفضة",
        description: `سيرتك الذاتية حصلت على ${cvScore}/100 — أقل من الحد التنافسي`,
        impact: "high",
        fix: "اتبع مقترحات التحسين في تحليل سيرتك الذاتية",
      })
    }

    if (linkedinScore === null) {
      blockers.push({
        title: "لم يُربط ملف LinkedIn بعد",
        description: "يستخدم 90٪ من المسؤولين السعوديين LinkedIn في التوظيف. احصل على تحليل دقيق بربط ملفك.",
        impact: "high",
        fix: "اذهب إلى قسم تحليل LinkedIn وأدخل محتوى ملفك",
      })
    } else if (linkedinScore < 60) {
      blockers.push({
        title: "ملف LinkedIn ضعيف",
        description: "ملفك الشخصي على LinkedIn يحتاج إلى تحسين",
        impact: "medium",
        fix: "طبّق مقترحات LinkedIn من تحليلك",
      })
    }

    if (skillsScore < 40) {
      blockers.push({
        title: "قائمة مهارات محدودة",
        description: "أضف مهارات تقنية ومنصات وأدوات بجوار المهارات الناعمة لرفع ظهورك في نتائج البحث",
        impact: "medium",
        fix: "أضف 10+ مهارات موزعة على أدوات، منصات، ومنهجيات",
      })
    }

    if (certScore < 20) {
      blockers.push({
        title: "لا توجد شهادات احترافية معتمدة",
        description: "الشهادات المعتمدة (PMP، CSCP، AWS، SOCPA...) ترفع مصداقيتك بشكل ملحوظ",
        impact: "medium",
        fix: "احصل على شهادة احترافية واحدة معترف بها دولياً أو محلياً",
      })
    }

    return blockers
  }

  private buildPlan(linkedinScore: number | null): ImprovementPlan {
    const linkedinFirstStep = linkedinScore === null
      ? {
          taskAr: "اربط ملف LinkedIn — الصق محتواه في صفحة التحليل لفتح تقييمه",
          estimatedImpact: 12,
          category: "linkedin" as const,
        }
      : {
          taskAr: "حسّن عنوان LinkedIn ومقدمته حسب نتائج تحليلك",
          estimatedImpact: 10,
          category: "linkedin" as const,
        }

    return {
      next24h: [
        {
          taskAr: "راجع تحليل سيرتك الذاتية وأصلح المشكلات الحرجة",
          estimatedImpact: 8,
          category: "cv",
        },
        {
          taskAr: "أضف 5 إنجازات موثّقة بأرقام إلى قسم الخبرة",
          estimatedImpact: 6,
          category: "cv",
        },
      ],
      next7days: [
        linkedinFirstStep,
        {
          taskAr: "قدّم على 3 وظائف على الأقل باستخدام سيرتك المخصّصة",
          estimatedImpact: 5,
          category: "networking",
        },
        {
          taskAr: "ابحث عن شهادة احترافية معتمدة في مجالك وسجّل فيها",
          estimatedImpact: 12,
          category: "certification",
        },
      ],
      next30days: [
        {
          taskAr: "أتمّ شهادة احترافية واحدة في تخصصك",
          estimatedImpact: 20,
          category: "certification",
        },
        {
          taskAr: "أضف 10 اتصالات جديدة على LinkedIn في قطاعك المستهدف",
          estimatedImpact: 8,
          category: "networking",
        },
        {
          taskAr: "اطلب 2–3 توصيات على LinkedIn من زملاء أو مديرين سابقين",
          estimatedImpact: 10,
          category: "linkedin",
        },
      ],
    }
  }
}

// ─── Sub-score helpers ──────────────────────────────────────────────────────

function scoreSkills(parsed: ParsedCV | null): number {
  if (!parsed) return 0
  const skills = (parsed.skills ?? []).map((s) => String(s ?? "").trim()).filter(Boolean)
  if (skills.length === 0) return 0

  const unique = Array.from(new Set(skills.map((s) => s.toLowerCase())))
  const blob = unique.join(" ")

  // (1) Count — cap low, reward presence not inflation. 10+ unique = max.
  const countPts = Math.min(35, unique.length * 3.5)

  // (2) Diversity across skill buckets. 4+ buckets = max.
  const bucketsHit = Object.values(SKILL_BUCKETS).filter((re) => re.test(blob)).length
  const diversityPts = Math.min(30, bucketsHit * 8)

  // (3) Seniority / leadership language inside skills/summary/experience.
  const seniorityBlob = [
    parsed.summary ?? "",
    parsed.summaryAr ?? "",
    blob,
    (parsed.experience ?? []).flatMap((e) => [e.title ?? "", ...(e.bullets ?? [])]).join(" "),
  ].join(" ")
  const seniorityHits = (seniorityBlob.match(SENIORITY_TOKENS) ?? []).length
  const seniorityPts = Math.min(20, seniorityHits * 4)

  // (4) Bilingual bonus. Saudi market values Arabic + English both visible.
  const hasArabic = (parsed.languages ?? []).some((l) => /arabic|عرب/i.test(l.name ?? "")) ||
    Boolean(parsed.summaryAr) || Boolean(parsed.nameAr)
  const hasEnglish = (parsed.languages ?? []).some((l) => /english|إنجل/i.test(l.name ?? "")) ||
    /[A-Za-z]{4,}/.test(parsed.summary ?? "")
  const langPts = hasArabic && hasEnglish ? 15 : hasArabic || hasEnglish ? 8 : 0

  return Math.max(0, Math.min(100, Math.round(countPts + diversityPts + seniorityPts + langPts)))
}

function scoreCerts(parsed: ParsedCV | null): number {
  const entries = parsed?.certifications ?? []
  if (entries.length === 0) return 0
  let total = 0
  for (const entry of entries) {
    const text = String(entry ?? "").toLowerCase()
    if (FORMAL_CERT_RE.test(text)) total += 25
    else total += 5
  }
  return Math.min(100, total)
}

export const employabilityService = new EmployabilityService()
