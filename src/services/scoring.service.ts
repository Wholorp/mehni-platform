/**
 * ScoringService — rule-based deterministic CV scoring.
 *
 * Previously used Claude LLM for every score. Replaced with a fast,
 * cheap, explainable rule engine. No AI calls in the default path.
 *
 * Score breakdown (weighted total = 100):
 *   atsScore          20%
 *   structureScore    15%
 *   contentScore      20%
 *   keywordScore      20%
 *   experienceScore   15%
 *   saudiMarketScore  10%
 *
 * Each sub-score is 0..100. Rules add/subtract points based on
 * measurable signals only — presence of sections, bullet patterns,
 * metrics in text, keyword density, etc. No subjective AI judgments.
 *
 * Optional AI enhancement layer is disabled by default and can be
 * enabled later via `score(parsed, { useAI: true })` — it does not
 * affect the numeric score, only enriches `issues` / `fixes` text.
 */

import type { ParsedCV, CVScores, CVIssue, CVFix, WorkExperience } from "@/types"

// ─── Weights ──────────────────────────────────────────────────────────────────
// Hiring-quality weighting: real impact > formatting perfection.
// Content + Experience = 55%. ATS + Structure = 20% (floor, not ceiling).
const WEIGHTS = {
  content: 0.30,
  experience: 0.25,
  keyword: 0.15,
  ats: 0.10,
  structure: 0.10,
  saudi: 0.10,
} as const

// ─── Keyword categories (for diversity scoring) ───────────────────────────────
// Each CV is scored on how many *categories* it covers, not just raw count.
// 10 strong diverse skills > 20 redundant ones.
const SKILL_CATEGORIES: Record<string, string[]> = {
  frontend: ["react", "next", "vue", "svelte", "angular", "tailwind", "css", "html", "typescript", "javascript", "redux", "zustand"],
  backend: ["node", "express", "nest", "fastapi", "django", "flask", "spring", "rails", "laravel", "go", "rust", "java", "python", "php", "ruby", ".net", "c#"],
  database: ["postgres", "postgresql", "mysql", "mongodb", "redis", "dynamodb", "elasticsearch", "cassandra", "sqlite", "prisma", "sequelize"],
  cloud: ["aws", "gcp", "azure", "lambda", "ec2", "s3", "rds", "cloudfront", "route53"],
  devops: ["docker", "kubernetes", "k8s", "terraform", "ansible", "jenkins", "ci/cd", "github actions", "gitlab ci", "helm", "argocd"],
  data: ["kafka", "spark", "airflow", "snowflake", "bigquery", "dbt", "etl", "hadoop"],
  architecture: ["microservices", "event-driven", "system design", "distributed", "scalability", "high availability", "graphql", "rest api"],
  mobile: ["react native", "flutter", "swift", "kotlin", "ios", "android"],
  testing: ["jest", "cypress", "playwright", "pytest", "junit", "tdd"],
}

/** Seniority signals — architecture + leadership + scale ownership. */
const SENIORITY_KEYWORDS = [
  "architect", "architecture", "led", "leading", "leadership", "mentor", "mentored",
  "owned", "ownership", "scaled", "scaling", "system design", "distributed",
  "strategy", "roadmap", "principal", "staff", "senior", "head of", "director",
  "قاد", "قيادة", "أشرف", "مسؤولية", "استراتيجية",
]

/** Scale/impact signals — indicates production ownership at size. */
const SCALE_KEYWORDS = [
  "users", "customers", "clients", "transactions", "requests", "rps", "qps",
  "revenue", "million", "billion", "مليون", "مليار", "مستخدم", "عميل", "معاملة",
  "production", "live", "concurrent", "peak", "throughput", "latency", "uptime",
]

// ─── Lexicons (Arabic + English) ──────────────────────────────────────────────

/**
 * Strong action verbs — profession-agnostic. Verbs span 20+ domains so a CV
 * from any field (engineer, teacher, lawyer, nurse, hotelier) can trigger
 * the "starts with action verb" signal. Ordering: alphabetized within groups.
 */
const ACTION_VERBS = [
  // ── Core impact (any role) ──
  "achieved", "accelerated", "accomplished", "advanced", "boosted", "built",
  "completed", "contributed", "created", "delivered", "designed", "developed",
  "drove", "eliminated", "enabled", "engineered", "established", "executed",
  "expanded", "founded", "grew", "implemented", "improved", "increased",
  "initiated", "introduced", "launched", "led", "leveraged", "managed",
  "optimized", "orchestrated", "overhauled", "oversaw", "owned", "pioneered",
  "produced", "reduced", "refined", "reorganized", "scaled", "shipped",
  "spearheaded", "streamlined", "strengthened", "transformed", "turned",
  "cut", "saved", "exceeded", "surpassed",
  // ── Leadership / People ──
  "coached", "directed", "facilitated", "guided", "hired", "mentored",
  "motivated", "onboarded", "recruited", "supervised", "trained",
  // ── Engineering / Tech ──
  "architected", "automated", "benchmarked", "debugged", "deployed",
  "diagnosed", "integrated", "migrated", "productionized", "profiled",
  "prototyped", "rearchitected", "rebuilt", "refactored", "released",
  "rolled", "tested", "troubleshot",
  // ── Sales ──
  "closed", "converted", "negotiated", "pitched", "prospected", "secured",
  "signed", "sold", "sourced", "upsold", "won",
  // ── Marketing / Growth / Content ──
  "advertised", "amplified", "authored", "blogged", "branded", "campaigned",
  "captured", "championed", "crafted", "edited", "engaged", "filmed",
  "hosted", "marketed", "positioned", "produced", "promoted", "published",
  "rebranded", "wrote",
  // ── Product / Design ──
  "conceived", "iterated", "piloted", "redesigned", "researched",
  "shaped", "sketched", "validated", "wireframed",
  // ── Finance / Accounting / Audit ──
  "allocated", "analyzed", "audited", "balanced", "budgeted", "calculated",
  "consolidated", "forecasted", "invested", "projected", "reconciled",
  "reported", "reviewed",
  // ── HR / Operations ──
  "administered", "assigned", "coordinated", "dispatched", "organized",
  "planned", "procured", "scheduled", "standardized",
  // ── Healthcare ──
  "administered", "assessed", "diagnosed", "examined", "monitored",
  "nursed", "operated", "performed", "prescribed", "rehabilitated",
  "screened", "stabilized", "treated", "triaged", "vaccinated",
  // ── Education / Academia ──
  "assessed", "curated", "educated", "evaluated", "graded", "instructed",
  "lectured", "taught", "tutored",
  // ── Legal / Compliance ──
  "advised", "arbitrated", "argued", "defended", "drafted", "filed",
  "litigated", "mediated", "prosecuted", "represented", "ruled",
  // ── Customer / Support / Hospitality ──
  "answered", "escalated", "greeted", "handled", "resolved", "served",
  "welcomed",
  // ── Construction / Manufacturing / Logistics ──
  "assembled", "constructed", "fabricated", "inspected", "installed",
  "maintained", "manufactured", "shipped", "transported",
  // ── Research / Science ──
  "authored", "cited", "conducted", "discovered", "experimented",
  "hypothesized", "investigated", "observed", "published",
  // ── Presenting / Communication ──
  "communicated", "demonstrated", "influenced", "negotiated", "persuaded",
  "presented",
  // ── Arabic (cross-domain) ──
  "قاد", "أدار", "طور", "طوّر", "صمم", "بنى", "أنشأ", "نفذ", "نفّذ",
  "أطلق", "حقق", "حقّق", "زاد", "رفع", "خفض", "خفّض", "قلّل", "حسّن",
  "أشرف", "درّب", "درّس", "علّم", "عالج", "شخّص", "مثّل", "ترافع",
  "صاغ", "حرّر", "نشر", "ألّف", "ابتكر", "أتمت", "أنجز", "سلّم",
  "باع", "سوّق", "تفاوض", "راجع", "دقّق", "نظّم", "خدم", "استقبل",
  "صنع", "ركّب", "أنتج", "طبخ", "استشار", "قدّم", "أعدّ", "حقّق",
]

/**
 * Outcome / result signals — indicate something changed, was delivered,
 * or an impact occurred. Overlap with action verbs is fine; these fire
 * anywhere in the bullet (not only at start).
 */
const OUTCOME_REGEX = new RegExp(
  [
    "\\b(",
    // Past / gerund / present forms matched via optional suffix groups.
    "reduc(?:ed|ing)|decreas(?:ed|ing)|cut|cutting|sav(?:ed|ing)|lower(?:ed|ing)|minimiz(?:ed|ing)|dropp(?:ed|ing)|shrunk|shrinking|",
    "increas(?:ed|ing)|rais(?:ed|ing)|lift(?:ed|ing)|rose|risen|jump(?:ed|ing)|surg(?:ed|ing)|post(?:ed|ing)|",
    "boost(?:ed|ing)|grew|grown|growing|doubl(?:ed|ing)|tripl(?:ed|ing)|quadrupl(?:ed|ing)|multipl(?:ied|ying)|expand(?:ed|ing)|",
    "improv(?:ed|ing)|enhanc(?:ed|ing)|upgrad(?:ed|ing)|optimiz(?:ed|ing)|streamlin(?:ed|ing)|accelerat(?:ed|ing)|",
    "eliminat(?:ed|ing)|prevent(?:ed|ing)|avoid(?:ed|ing)|resolv(?:ed|ing)|fix(?:ed|ing)|recover(?:ed|ing)|revers(?:ed|ing)|turned around|",
    "deliver(?:ed|ing)|launch(?:ed|ing)|shipp(?:ed|ing)|releas(?:ed|ing)|complet(?:ed|ing)|finaliz(?:ed|ing)|wrapp(?:ed|ing)|publish(?:ed|ing)|",
    "achiev(?:ed|ing)|exceed(?:ed|ing)|surpass(?:ed|ing)|beat|beating|hit|hitting|met|meeting|reach(?:ed|ing)|land(?:ed|ing)|captur(?:ed|ing)|",
    "adopt(?:ed|ing)|approv(?:ed|ing)|certif(?:ied|ying)|sign(?:ed|ing)|clos(?:ed|ing)|won|winning|secur(?:ed|ing)|plac(?:ed|ing)|promot(?:ed|ing)|",
    "rolled out|rolling out|scal(?:ed|ing)|roll(?:ed|ing)|",
    "result(?:ed|ing) in|led to|leading to|contribut(?:ed|ing) to|drove|driving|yield(?:ed|ing)|enabl(?:ed|ing)|unlock(?:ed|ing)|",
    "from\\s+\\d[\\d,.]*\\s*[a-z%$€£ريال]*\\s+to\\s+\\d|",                   // "from X to Y"
    "by\\s+\\d[\\d,.]*\\s*%|",                                                // "by N%"
    "up to\\s+\\d|",
    // Arabic
    "خفّض|خفض|قلّل|قلل|وفّر|وفر|",
    "زاد|رفع|رفعت|ضاعف|ثلّث|ضاعفت|",
    "حسّن|حسن|طوّر|سرّع|",
    "أنجز|سلّم|أطلق|أنهى|أكمل|",
    "أدى إلى|أسفر عن|أسهم في|أثّر|",
    "تجاوز|حقّق",
    ")\\b",
  ].join(""),
  "i"
)

/** Domain-agnostic scale nouns — something big/many was handled. */
const SCALE_NOUNS = [
  // Users / audience
  "users", "customers", "clients", "visitors", "viewers", "readers",
  "subscribers", "followers", "members", "accounts", "attendees", "participants",
  // Care / service recipients
  "patients", "cases", "claimants", "beneficiaries", "citizens", "residents",
  // Learning
  "students", "pupils", "learners", "trainees", "apprentices",
  // Hospitality
  "guests", "diners", "bookings", "reservations", "rooms", "covers",
  // Commerce / ops
  "orders", "shipments", "deliveries", "transactions", "invoices",
  "deals", "leads", "contracts", "tickets", "sessions", "calls",
  "requests", "appointments", "bookings", "inquiries",
  // Media / output
  "articles", "posts", "episodes", "videos", "papers", "publications",
  "chapters", "pages", "campaigns",
  // Industrial / logistics
  "units", "skus", "pallets", "batches", "loads", "trips",
  // People-led
  "engineers", "developers", "reports", "staff", "employees", "team",
  "teams", "squads", "cohorts",
  // Reach geography
  "countries", "regions", "markets", "cities", "branches", "stores", "sites",
  // Money
  "revenue", "sales", "gmv", "arr", "mrr", "budget", "savings",
  // Arabic
  "مستخدم", "عميل", "زائر", "طالب", "مريض", "ضيف", "حجز", "حالة",
  "طلب", "معاملة", "صفقة", "تذكرة", "قضية", "جلسة", "مقال", "حلقة",
  "فريق", "موظف", "مهندس", "مدينة", "فرع", "إيراد", "ميزانية",
]

/** Impact / outcome domain terms — reward regardless of field. */
const IMPACT_TERMS = [
  // Business / money
  "revenue", "profit", "margin", "cost", "savings", "growth", "conversion",
  "churn", "retention", "acquisition", "ltv", "cac", "roi", "roas", "aov",
  "nps", "csat", "ces", "sla", "slo",
  // Quality / delivery
  "uptime", "availability", "latency", "throughput", "defects", "yield",
  "accuracy", "precision", "recall", "fill-rate", "fill rate", "on-time", "on time",
  // Safety / compliance
  "safety", "compliance", "audit", "regulation", "standard", "policy",
  "iso", "sox", "gdpr", "hipaa", "pci",
  // Clinical / education / legal outcomes
  "outcome", "recovery", "survival", "remission", "readmission",
  "pass rate", "graduation", "completion rate", "test score",
  "verdict", "ruling", "settlement", "win rate", "favorable",
  // Customer / human
  "satisfaction", "engagement", "loyalty", "experience",
  // Arabic
  "إيراد", "إيرادات", "ربح", "هامش", "تكلفة", "توفير", "نمو",
  "رضا", "التزام", "امتثال", "جودة", "سلامة", "كفاءة", "معدل", "نسبة نجاح",
  "تدقيق", "مراجعة", "شفاء", "نتيجة", "حكم", "تسوية",
]

/** Weak/generic phrases that signal low-impact responsibility lists. */
const WEAK_PHRASES = [
  "responsible for", "duties include", "duties included", "tasks included",
  "worked on", "helped with", "assisted in", "assisted with",
  "participated in", "involved in", "in charge of", "tasked with",
  "day-to-day", "day to day", "general duties", "various tasks",
  "various responsibilities", "other duties",
  "مسؤول عن", "المهام", "ساعدت", "شاركت", "قمت بـ", "قمت بـ",
]

/** Saudi market signal terms. */
const SAUDI_TERMS = [
  "vision 2030", "رؤية 2030", "neom", "نيوم", "aramco", "أرامكو",
  "saudi", "سعود", "riyadh", "الرياض", "jeddah", "جدة", "dammam", "الدمام",
  "kacst", "stc", "sabic", "سابك", "pif", "صندوق الاستثمارات",
  "red sea", "البحر الأحمر", "qiddiya", "القدية", "roshn", "روشن",
]

/**
 * Metric pattern — numbers, %, currency, multipliers, time units, scale nouns.
 * Broad on purpose: a bullet with "6 hours" or "180k LOC" is a concrete metric.
 * Matches either `<number><unit>` (tight) or `<number> <unit>` (spaced).
 */
const METRIC_REGEX = new RegExp(
  [
    // Tight/spaced numeric + unit (e.g. 34%, 2.4M, SAR 1.2M, 820ms, 180k)
    "\\b\\d+(?:[.,]\\d+)?\\+?\\s*(?:",
    "%|percent|بالمئة|",
    "k|m|b|million|billion|مليون|مليار|",
    "x|×|",
    "users?|customers?|clients?|مستخدم|عميل|",
    "ريال|sar|usd|eur|\\$|€|£|",
    "years?|yrs?|سنة|سنوات|",
    "months?|mos?|شهر|أشهر|",
    "weeks?|wks?|أسبوع|أسابيع|",
    "days?|يوم|أيام|",
    "hours?|hrs?|ساعة|ساعات|",
    "minutes?|mins?|دقيقة|دقائق|",
    "seconds?|secs?|ms|ثانية|ثوان|",
    "projects?|مشروع|مشاريع|",
    "people|employees?|engineers?|developers?|staff|reports?|شخص|موظف|مهندس|",
    "teams?|squads?|فريق|فرق|",
    "orders?|transactions?|sessions?|requests?|calls?|rps|qps|tps|معاملة|طلب|",
    "loc|lines|files|commits?|prs?|tickets?|bugs?|",
    "countries|regions|markets|cities|branches?|stores?|sites?|مدن|دول|فرع|فروع|",
    // ── Cross-domain scale nouns (healthcare, education, hospitality, etc.) ──
    "patients?|cases?|claims?|beneficiaries|citizens?|residents?|",
    "students?|pupils?|learners?|trainees?|apprentices?|",
    "guests?|diners?|bookings?|reservations?|rooms?|covers?|",
    "deals?|leads?|contracts?|appointments?|inquiries|",
    "shipments?|deliveries|invoices?|units?|skus?|pallets?|batches?|",
    "articles?|posts?|episodes?|videos?|papers?|publications?|campaigns?|",
    "subscribers?|followers?|viewers?|readers?|visitors?|attendees?|",
    "مريض|مرضى|طالب|طلاب|ضيف|ضيوف|حجز|حالة|حالات|قضية|قضايا|مقال|مقالات|",
    ")\\b",
  ].join(""),
  "i"
)

// ─── Helpers ──────────────────────────────────────────────────────────────────

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

const norm = (s: string) => s.toLowerCase().trim()

const startsWithActionVerb = (bullet: string): boolean => {
  const first = norm(bullet).split(/\s+/)[0]?.replace(/[^\w\u0600-\u06FF]/g, "") ?? ""
  return ACTION_VERBS.some((v) => first === v || first.startsWith(v))
}

const hasMetric = (text: string): boolean => METRIC_REGEX.test(text)

const hasWeakPhrase = (text: string): boolean => {
  const t = norm(text)
  return WEAK_PHRASES.some((p) => t.includes(p))
}

// ─── Universal content signals (profession-agnostic) ──────────────────────────
// Each signal fires on evidence of quality achievement in ANY field.
// A bullet like "Taught 180 students; pass rate rose from 72% to 91%"
// triggers action+outcome+scale+impact without a single tech keyword.

const hasOutcome = (text: string): boolean => OUTCOME_REGEX.test(text)

/** Scale = number co-located with a domain noun. Catches "180 students",
 * "3.4k orders/day", "$4.2M revenue", "240 tickets", etc. */
function hasScale(text: string): boolean {
  if (hasMetric(text)) return true // METRIC_REGEX already covers most
  const t = norm(text)
  // Fallback: any digit near any scale noun within ~30 chars
  for (const noun of SCALE_NOUNS) {
    const idx = t.indexOf(noun)
    if (idx < 0) continue
    const window = t.slice(Math.max(0, idx - 30), idx + noun.length + 30)
    if (/\d/.test(window)) return true
  }
  return false
}

/** Impact term presence (business/clinical/operational/academic outcome word). */
function hasImpactTerm(text: string): boolean {
  const t = norm(text)
  return IMPACT_TERMS.some((k) => t.includes(k))
}

/** Count scale signals — a SCALE_KEYWORDS token appearing as a whole word AND
 * with a digit within ~30 characters. Stops false positives like matching
 * "production" inside "in production for testing" without any quantity. */
function countScaleSignals(blob: string): number {
  if (!blob) return 0
  let count = 0
  for (const kw of SCALE_KEYWORDS) {
    // Word-boundary regex. Arabic tokens have no \b, so we flank with
    // whitespace/string-edge instead.
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const re = /[\u0600-\u06FF]/.test(kw)
      ? new RegExp(`(^|\\s)${escaped}(\\s|$|[،.,])`, "g")
      : new RegExp(`\\b${escaped}\\b`, "g")
    let m: RegExpExecArray | null
    while ((m = re.exec(blob)) !== null) {
      const idx = m.index
      const window = blob.slice(Math.max(0, idx - 30), idx + kw.length + 30)
      if (/\d/.test(window)) count += 1
      if (!re.global) break
    }
  }
  return count
}

// ─── Sub-scorers ──────────────────────────────────────────────────────────────

/** Required sections present + contact completeness + parse sanity. */
function scoreATS(parsed: ParsedCV): { score: number; issues: CVIssue[] } {
  let score = 100
  const issues: CVIssue[] = []

  // Contact — critical-only. ATS needs *some* way to reach the candidate.
  if (!parsed.email) {
    score -= 15
    issues.push({ type: "ats", severity: "high", message: "Missing email", messageAr: "الإيميل مفقود" })
  }
  if (!parsed.phone) {
    score -= 8
    issues.push({ type: "ats", severity: "medium", message: "Missing phone number", messageAr: "رقم الهاتف مفقود" })
  }
  if (!parsed.location) {
    score -= 2
    issues.push({ type: "ats", severity: "low", message: "Missing location", messageAr: "الموقع الجغرافي مفقود" })
  }
  // Summary is a *content* concern, not an ATS blocker. Light penalty only.
  if (!parsed.summary && !parsed.summaryAr) {
    score -= 5
    issues.push({ type: "ats", severity: "low", message: "Missing professional summary", messageAr: "الملخص المهني مفقود" })
  }
  // Critical — ATS cannot match without these.
  if (parsed.skills.length === 0) {
    score -= 25
    issues.push({ type: "ats", severity: "critical", message: "Skills section empty — ATS will not match", messageAr: "قسم المهارات فارغ — لن يتطابق مع ATS" })
  }
  if (parsed.experience.length === 0) {
    score -= 25
    issues.push({ type: "ats", severity: "critical", message: "No work experience entries", messageAr: "لا توجد خبرات عملية" })
  }
  if (!parsed.name || parsed.name.trim().length < 2) {
    score -= 15
    issues.push({ type: "ats", severity: "critical", message: "Name not detected — parsing likely failed", messageAr: "لم يتم التعرف على الاسم — فشل التحليل على الأرجح" })
  }

  return { score: clamp(score), issues }
}

/** Section ordering, bullet counts, date clarity. */
function scoreStructure(parsed: ParsedCV): { score: number; issues: CVIssue[] } {
  let score = 100
  const issues: CVIssue[] = []

  // Structure = formatting sanity. Content quality handled elsewhere.
  if (parsed.education.length === 0) {
    score -= 8
    issues.push({ type: "structure", severity: "medium", message: "Missing education section", messageAr: "قسم التعليم مفقود" })
  }

  if (parsed.experience.length > 0) {
    const noBullets = parsed.experience.filter((e) => e.bullets.length === 0).length
    if (noBullets > 0) {
      score -= Math.min(15, noBullets * 6)
      issues.push({
        type: "structure",
        severity: noBullets >= 2 ? "medium" : "low",
        message: `${noBullets} experience entries have no bullet points`,
        messageAr: `${noBullets} وظيفة بدون نقاط توضيحية`,
      })
    }

    const missingDates = parsed.experience.filter((e) => !e.startDate).length
    if (missingDates > 0) {
      score -= missingDates * 4
      issues.push({
        type: "structure",
        severity: "low",
        message: `${missingDates} experience entries have unclear dates`,
        messageAr: `${missingDates} وظيفة بتواريخ غير واضحة`,
      })
    }

    const missingTitles = parsed.experience.filter((e) => !e.title || e.title.length < 2).length
    if (missingTitles > 0) {
      score -= missingTitles * 6
      issues.push({
        type: "structure",
        severity: "medium",
        message: "Job title unclear in one or more entries",
        messageAr: "المسمى الوظيفي غير واضح في وظيفة أو أكثر",
      })
    }

    // Bullet count — very lenient. No penalty if avg >= 2.
    const avgBullets =
      parsed.experience.reduce((a, e) => a + e.bullets.length, 0) / parsed.experience.length
    if (avgBullets < 1.5) {
      score -= 5
      issues.push({
        type: "structure",
        severity: "low",
        message: "Too few bullet points per role (aim for 3–5)",
        messageAr: "نقاط توضيحية قليلة لكل وظيفة (الأفضل 3–5)",
      })
    }
  }

  return { score: clamp(score), issues }
}

/**
 * Content quality — profession-agnostic achievement evaluator.
 *
 * Evaluates bullets across FIVE universal signals:
 *   1. Action ratio       — bullet starts with a strong verb (any domain)
 *   2. Outcome ratio      — bullet contains change/delivery language
 *   3. Scale score        — bullets carry numbers tied to domain nouns
 *   4. Impact score       — bullets reference business/clinical/op/academic
 *                           outcome terms (revenue, safety, retention,
 *                           pass rate, yield, satisfaction, win rate, …)
 *   5. Summary bonus      — presence of a 2–4 sentence summary
 *
 * Penalties: weak "responsible for" phrasing, duplicate bullets.
 *
 * Formula:
 *   base 10
 *   + actionRatio   * 20
 *   + outcomeRatio  * 20
 *   + scaleScore    (0..20)
 *   + impactScore   (0..20)
 *   + summaryBonus  (0..10)
 *   − weakPenalty   (0..15)
 *   − duplicatePenalty (0..15)
 *
 * Target bands:
 *   weak CV        30–60   (few signals, many weak phrases)
 *   average CV     60–75   (some action, sparse outcomes)
 *   strong CV      80–90   (action + outcomes, scale or impact)
 *   exceptional    90–100  (all signals dense)
 *
 * Fairness: none of the signals require tech/financial keywords. A teacher,
 * nurse, lawyer, or support agent with rich achievement bullets scores
 * equally to an engineer with latency numbers.
 */
function scoreContent(parsed: ParsedCV): { score: number; issues: CVIssue[] } {
  const issues: CVIssue[] = []
  const allBullets = parsed.experience.flatMap((e) => e.bullets).filter((b) => b.trim().length > 0)

  if (allBullets.length === 0) {
    if (parsed.experience.length > 0) {
      issues.push({ type: "content", severity: "critical", message: "No bullet content to evaluate", messageAr: "لا يوجد محتوى نقاط للتقييم" })
    }
    return { score: 0, issues }
  }

  const total = allBullets.length

  // ── Signal counters ─────────────────────────────────────────────────────
  const actionCount  = allBullets.filter(startsWithActionVerb).length
  const outcomeCount = allBullets.filter(hasOutcome).length
  const scaleCount   = allBullets.filter(hasScale).length
  const impactCount  = allBullets.filter(hasImpactTerm).length
  const weakCount    = allBullets.filter(hasWeakPhrase).length

  const actionRatio  = actionCount  / total
  const outcomeRatio = outcomeCount / total
  const scaleRatio   = scaleCount   / total
  const impactRatio  = impactCount  / total
  const weakRatio    = weakCount    / total

  // ── Scale score (0..20) ────────────────────────────────────────────────
  // Rewards bullets with numbers attached to domain nouns. Not required —
  // bullets with no numbers can still hit action+outcome+impact.
  const scaleScore = Math.min(20, Math.round(scaleRatio * 22))

  // ── Impact score (0..20) ───────────────────────────────────────────────
  // Rewards cross-domain outcome terminology. Two routes to max:
  //   (a) high density across bullets (impactRatio near 1) → 15
  //   (b) diverse impact terms present                      → up to +5
  const bulletBlob = norm(allBullets.join(" "))
  const summaryBlob = norm((parsed.summary ?? "") + " " + (parsed.summaryAr ?? ""))
  const impactTermsHit = new Set(
    IMPACT_TERMS.filter((k) => bulletBlob.includes(k) || summaryBlob.includes(k))
  ).size
  const impactDensityPts = Math.round(impactRatio * 15)          // 0..15
  const impactDiversityPts = Math.min(5, impactTermsHit)         // 0..5
  const impactScore = Math.min(20, impactDensityPts + impactDiversityPts)

  // ── Summary bonus (0..10) — measured in words, not chars, so Arabic and
  //    English summaries are scored on the same footing. Arabic is denser per
  //    character than English; word count levels the playing field.
  const summaryText = (parsed.summary || parsed.summaryAr || "").trim()
  const summaryWords = summaryText ? summaryText.split(/\s+/).length : 0
  const summaryBonus =
    summaryWords >= 25 && summaryWords <= 120 ? 10 :
    summaryWords >= 12 ? 7 :
    summaryWords >= 5  ? 4 :
    summaryWords > 0   ? 2 : 0
  const summaryLen = summaryText.length

  // ── Weak & duplicate penalties ─────────────────────────────────────────
  const weakPenalty = Math.min(15, Math.round(weakRatio * 25))
  const normalized = allBullets.map((b) => norm(b).replace(/\s+/g, " "))
  const dupCount = normalized.length - new Set(normalized).size
  const duplicatePenalty = Math.min(15, dupCount * 5)

  // ── Compose ────────────────────────────────────────────────────────────
  let score =
    10 +                                      // base
    Math.round(actionRatio  * 20) +           // up to +20
    Math.round(outcomeRatio * 20) +           // up to +20
    scaleScore +                              // up to +20
    impactScore +                             // up to +20
    summaryBonus                              // up to +10
  score -= weakPenalty
  score -= duplicatePenalty
  // Max theoretical: 10+20+20+20+20+10 = 100. Penalties push bands down.

  // ── Issues (diagnostic — unchanged semantics, thresholds slightly
  //    loosened for cross-domain fairness) ──────────────────────────────
  if (actionRatio < 0.4) {
    issues.push({
      type: "content", severity: "high",
      message: "Many bullets don't start with action verbs",
      messageAr: "نقاط كثيرة لا تبدأ بأفعال إنجاز قوية",
    })
  }
  if (outcomeRatio < 0.3 && impactRatio < 0.3) {
    issues.push({
      type: "content", severity: "high",
      message: "Bullets describe tasks, not outcomes — show what changed",
      messageAr: "النقاط تصف المهام لا النتائج — وضّح ما الذي تغيّر",
    })
  }
  if (scaleRatio < 0.25) {
    issues.push({
      type: "content", severity: "medium",
      message: "Add scale — how many, how much, how often (numbers reward but aren't mandatory)",
      messageAr: "أضف حجماً — كم، كم المرات — الأرقام تعزّز الأثر",
    })
  }
  if (weakRatio > 0.2) {
    issues.push({
      type: "content", severity: "medium",
      message: 'Too many generic "responsible for" style bullets',
      messageAr: "نقاط عامة كثيرة من نوع \"مسؤول عن\"",
    })
  }
  if (dupCount > 0) {
    issues.push({
      type: "content", severity: "medium",
      message: `${dupCount} duplicate bullet points detected`,
      messageAr: `${dupCount} نقاط مكررة`,
    })
  }
  if (summaryLen === 0) {
    issues.push({
      type: "content", severity: "medium",
      message: "No professional summary — add a 2–4 sentence summary",
      messageAr: "لا يوجد ملخص مهني — أضف ملخصاً من 2–4 جمل",
    })
  }

  return { score: clamp(score), issues }
}

/** Skill count + diversity + certs + languages. JD keyword match optional. */
function scoreKeyword(
  parsed: ParsedCV,
  jdKeywords?: string[]
): { score: number; issues: CVIssue[]; missing: string[] } {
  const issues: CVIssue[] = []
  const skillCount = parsed.skills.length
  const uniqueSkills = new Set(parsed.skills.map(norm))

  // 1) Raw skill count — deliberately capped low. Reward presence, not inflation.
  //    6 skills already near cap. Beyond 10, no further count reward.
  const countPoints = Math.min(20, skillCount * 2.5)

  // 2) Category diversity — dominant signal. Covering 5+ categories = top-tier.
  const skillBlob = norm(parsed.skills.join(" "))
  const coveredCategories = Object.entries(SKILL_CATEGORIES).filter(
    ([, kws]) => kws.some((k) => skillBlob.includes(k))
  ).length
  // 1 cat = +6, 3 = +18, 5+ = +30
  const diversityPoints = Math.min(30, coveredCategories * 6)

  // 3) Seniority signals — search summary + titles + bullets.
  const seniorityBlob = norm(
    [
      parsed.summary ?? "",
      parsed.summaryAr ?? "",
      parsed.experience.flatMap((e) => [e.title, ...e.bullets]).join(" "),
    ].join(" ")
  )
  const seniorityHits = SENIORITY_KEYWORDS.filter((k) => seniorityBlob.includes(k)).length
  const seniorityPoints = Math.min(20, seniorityHits * 3)

  // 4) Certifications — quality signal, heavier per-unit than raw skills.
  const certPoints = Math.min(15, parsed.certifications.length * 5)

  // 5) Languages
  const langPoints = parsed.languages.length >= 2 ? 10 : parsed.languages.length === 1 ? 5 : 0

  // 6) Duplicate penalty
  const dupPenalty = (skillCount - uniqueSkills.size) * 3

  // Max: 10 + 20 + 30 + 20 + 15 + 10 = 105 → clamped to 100.
  let score = 10 + countPoints + diversityPoints + seniorityPoints + certPoints + langPoints - dupPenalty

  if (uniqueSkills.size < skillCount) {
    issues.push({
      type: "keyword",
      severity: "low",
      message: "Duplicate skills detected",
      messageAr: "مهارات مكررة",
    })
  }

  if (coveredCategories < 3) {
    issues.push({
      type: "keyword",
      severity: "medium",
      message: "Skills lack breadth — add more tools, platforms, or methods relevant to your field",
      messageAr: "المهارات تفتقر للتنوع — أضف أدوات أو منصات أو منهجيات أكثر في مجالك",
    })
  }

  if (skillCount < 6) {
    issues.push({
      type: "keyword",
      severity: "high",
      message: "Too few skills — aim for 10+ relevant keywords",
      messageAr: "مهارات قليلة — الأفضل 10+ مهارات ذات صلة",
    })
  }

  // JD matching — when JD keywords provided, the score REFLECTS the match ratio.
  // No artificial floor: 0% match → 0, 100% match → 100. Skill breadth adds a
  // small ceiling bump (up to +10) so a broadly-skilled candidate who misses
  // some JD terms is not punished to zero.
  const missing: string[] = []
  if (jdKeywords && jdKeywords.length > 0) {
    const cvText = norm(
      [
        parsed.summary ?? "",
        parsed.summaryAr ?? "",
        parsed.skills.join(" "),
        parsed.experience.flatMap((e) => [e.title, ...e.bullets]).join(" "),
      ].join(" ")
    )
    const hits = jdKeywords.filter((k) => {
      const needle = norm(k)
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      const re = /[\u0600-\u06FF]/.test(needle)
        ? new RegExp(`(^|\\s|[،.,])${escaped}(\\s|$|[،.,])`)
        : new RegExp(`\\b${escaped}\\b`)
      return re.test(cvText)
    })
    const matchRatio = hits.length / jdKeywords.length
    // Pure proportional scoring. 50% match = 50. 0% = 0 + small breadth credit.
    score = Math.round(matchRatio * 90 + Math.min(10, skillCount))
    jdKeywords.forEach((k) => {
      if (!hits.includes(k)) missing.push(k)
    })
    if (matchRatio < 0.5) {
      issues.push({
        type: "keyword",
        severity: "high",
        message: `Only ${hits.length}/${jdKeywords.length} target keywords found`,
        messageAr: `${hits.length} من ${jdKeywords.length} كلمات مفتاحية موجودة فقط`,
      })
    }
  }

  return { score: clamp(score), issues, missing }
}

/** Years of experience, role progression, detail depth. */
function scoreExperience(parsed: ParsedCV): { score: number; issues: CVIssue[] } {
  const issues: CVIssue[] = []
  const exp = parsed.experience

  if (exp.length === 0) {
    issues.push({ type: "structure", severity: "critical", message: "No work experience", messageAr: "لا توجد خبرة عملية" })
    return { score: 0, issues }
  }

  // Estimate years from date ranges
  const years = estimateYears(exp)
  // 0y → 0, 2y → +16, 5y+ → +30 (reduced from 40 to make room for impact)
  const yearsPoints = Math.min(30, Math.round(years * 6))

  // Role count — up to +15 for 3+ roles (shows progression)
  const rolePoints = Math.min(15, exp.length * 5)

  // Detail — avg bullet length
  const allBullets = exp.flatMap((e) => e.bullets)
  const avgLen = allBullets.length > 0
    ? allBullets.reduce((a, b) => a + b.length, 0) / allBullets.length
    : 0
  const detailPoints = avgLen >= 60 ? 15 : avgLen >= 30 ? 8 : avgLen > 0 ? 3 : 0

  // Current role bonus
  const currentBonus = exp.some((e) => e.isCurrent) ? 5 : 0

  // ── IMPACT BONUS (up to +20) — the core "hiring value" multiplier ──────────
  // Rewards bullets that prove real production ownership at scale.
  // Combines three orthogonal signals: metrics + leadership + scale.
  const bulletBlob = norm(allBullets.join(" "))
  const titleBlob  = norm(exp.map((e) => e.title).join(" "))

  // Metric density across bullets (0..1)
  const metricHits = allBullets.filter(hasMetric).length
  const metricDensity = allBullets.length > 0 ? metricHits / allBullets.length : 0
  const metricImpact = Math.round(metricDensity * 8) // up to +8

  // Leadership signals — mentored, led, owned, architected, etc.
  const leadershipHits = SENIORITY_KEYWORDS.filter((k) =>
    bulletBlob.includes(k) || titleBlob.includes(k)
  ).length
  const leadershipImpact = Math.min(6, leadershipHits) // up to +6

  // Scale signals — scale keyword must be a standalone word AND co-located with
  // a digit (within ~30 chars). "in production for testing" alone does not
  // count; "handled 2M transactions" or "scaled to 10K users" does.
  const scaleImpact = Math.min(6, countScaleSignals(bulletBlob)) // up to +6

  const impactBonus = metricImpact + leadershipImpact + scaleImpact

  // Short bullet penalty (lighter)
  const shortBullets = allBullets.filter((b) => b.length < 20).length
  const shortPenalty = Math.min(10, shortBullets * 2)

  const score =
    15 + yearsPoints + rolePoints + detailPoints + currentBonus + impactBonus - shortPenalty
  // Max reachable: 15 + 30 + 15 + 15 + 5 + 20 = 100. Strong CV hits 90+.

  if (years < 1) {
    issues.push({
      type: "content",
      severity: "medium",
      message: "Limited experience — highlight projects, internships, or education",
      messageAr: "خبرة محدودة — أبرز المشاريع والتدريب والتعليم",
    })
  }
  if (shortBullets > 2) {
    issues.push({
      type: "content",
      severity: "medium",
      message: "Several bullets are too short to convey impact",
      messageAr: "عدة نقاط قصيرة جداً لا توضح الأثر",
    })
  }

  return { score: clamp(score), issues }
}

function estimateYears(exp: WorkExperience[]): number {
  let totalMonths = 0
  const now = new Date()
  for (const e of exp) {
    const start = parseDate(e.startDate)
    const end = e.isCurrent ? now : parseDate(e.endDate) ?? now
    if (start) {
      const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth())
      if (months > 0) totalMonths += months
    }
  }
  return totalMonths / 12
}

function parseDate(s?: string): Date | null {
  if (!s) return null
  // Try YYYY, YYYY-MM, YYYY-MM-DD, MM/YYYY
  const yr = s.match(/(19|20)\d{2}/)
  if (!yr) return null
  const year = parseInt(yr[0], 10)
  const mm = s.match(/\b(0?[1-9]|1[0-2])\b/)
  const month = mm ? parseInt(mm[0], 10) - 1 : 0
  return new Date(year, month, 1)
}

/** Saudi / Vision 2030 / local market relevance. Baseline 0 — earned not gifted. */
function scoreSaudi(parsed: ParsedCV): { score: number; issues: CVIssue[] } {
  const issues: CVIssue[] = []
  let score = 0

  const fullText = norm(
    [
      parsed.summary ?? "",
      parsed.summaryAr ?? "",
      parsed.location ?? "",
      parsed.skills.join(" "),
      parsed.experience.flatMap((e) => [e.company, e.location ?? "", e.title, ...e.bullets]).join(" "),
      parsed.education.map((e) => `${e.institution} ${e.location ?? ""}`).join(" "),
      parsed.certifications.join(" "),
    ].join(" ")
  )

  // (1) Saudi market signals (companies, cities, Vision 2030). Up to 40.
  const saudiHits = SAUDI_TERMS.filter((t) => fullText.includes(norm(t))).length
  score += Math.min(40, saudiHits * 8)

  // (2) Saudi-recognised formal certifications. Up to 20.
  const saudiCertRe = /\b(socpa|scfhs|sce|saudi\s*council\s*of\s*engineers|hrsd|mhrsd)\b/i
  const saudiCertHits = parsed.certifications.filter((c) => saudiCertRe.test(String(c ?? ""))).length
  score += Math.min(20, saudiCertHits * 10)

  // (3) Arabic+English bilingualism. Essential for KSA hiring.
  const hasArabic = parsed.languages.some((l) => /arabic|عرب/i.test(l.name)) ||
    Boolean(parsed.summaryAr) || Boolean(parsed.nameAr)
  const hasEnglish = parsed.languages.some((l) => /english|إنجل/i.test(l.name)) ||
    /[A-Za-z]{4,}/.test(parsed.summary ?? "")
  if (hasArabic && hasEnglish) score += 25
  else if (hasArabic) score += 15
  else if (hasEnglish) score += 5

  if (!hasArabic) {
    issues.push({
      type: "saudi",
      severity: "low",
      message: "Arabic language proficiency not listed",
      messageAr: "اللغة العربية غير مذكورة ضمن اللغات",
    })
  }

  // (4) Saudi education. Up to 15.
  const saudiEduRe = /\b(king\s*(saud|abdulaziz|abdullah|fahd|faisal|khalid)|jeddah|riyadh|dhahran|dammam|kaust|kfupm|imam|um\s*al\s*qura|taibah|taif|tabuk|jazan|najran|najd|السعودية|جامعة\s*(الملك|الأمير|الإمام|أم\s*القرى)|جدة|الرياض|الدمام|الظهران)\b/i
  const saudiEduHits = parsed.education.filter((e) =>
    saudiEduRe.test(`${e.institution ?? ""} ${e.location ?? ""}`)).length
  if (saudiEduHits > 0) score += 15

  if (saudiHits === 0 && saudiCertHits === 0 && saudiEduHits === 0) {
    issues.push({
      type: "saudi",
      severity: "medium",
      message: "No Saudi market signals — mention local companies, cities, universities, or Vision 2030",
      messageAr: "لا توجد إشارات للسوق السعودي — اذكر شركات/جامعات/مدن محلية أو رؤية 2030",
    })
  }

  return { score: clamp(score), issues }
}

// ─── Domain detection (deterministic, keyword-based) ─────────────────────────
//
// Detects professional domain from job titles, skills, and education fields,
// then injects domain-specific examples into fixes. Pure keyword matching —
// no AI, no randomness, same CV → same domain → same fixes.
//
// Detection precedence: title matches weight ×3, skills ×2, bullets/education ×1.
// If no domain scores ≥ 2, falls back to "general" (neutral suggestions).

type Domain =
  | "software" | "data" | "design" | "marketing" | "sales"
  | "finance" | "accounting" | "hr" | "supply_chain" | "operations"
  | "customer_support" | "healthcare" | "education" | "legal"
  | "construction" | "hospitality" | "general"

interface DomainProfile {
  id: Domain
  labelEn: string
  labelAr: string
  // Detection keywords (lowercase, EN + AR). Include titles, specialties, common skills.
  keywords: string[]
  // Suggestion snippets used by buildFixes.
  toolExamplesEn: string
  toolExamplesAr: string
  metricExamplesEn: string
  metricExamplesAr: string
}

const DOMAIN_PROFILES: DomainProfile[] = [
  {
    id: "software",
    labelEn: "Software / Engineering", labelAr: "هندسة البرمجيات",
    keywords: [
      "software", "engineer", "developer", "programmer", "full stack", "fullstack",
      "frontend", "backend", "devops", "sre", "mobile", "ios", "android",
      "react", "node", "python", "java", "typescript", "docker", "kubernetes",
      "مهندس", "مطور", "مبرمج", "برمجة",
    ],
    toolExamplesEn: "tools like Git, Docker, cloud platforms (AWS/GCP/Azure), CI/CD, or frameworks relevant to your stack",
    toolExamplesAr: "أدوات مثل Git وDocker ومنصات سحابية (AWS/GCP/Azure) وCI/CD أو أطر عمل ضمن stackك",
    metricExamplesEn: "metrics like latency improvements, uptime %, users served, or deployment frequency",
    metricExamplesAr: "مقاييس مثل تحسين الأداء، نسبة التشغيل، عدد المستخدمين، أو تكرار النشر",
  },
  {
    id: "data",
    labelEn: "Data / Analytics", labelAr: "البيانات والتحليل",
    keywords: [
      "data analyst", "data scientist", "data engineer", "analytics", "bi",
      "business intelligence", "machine learning", "ml ", "ai ", "tableau",
      "power bi", "sql", "pandas", "snowflake", "bigquery", "dbt",
      "محلل بيانات", "عالم بيانات", "تحليل بيانات",
    ],
    toolExamplesEn: "tools like SQL, Python, Power BI, Tableau, or cloud data warehouses (Snowflake/BigQuery)",
    toolExamplesAr: "أدوات مثل SQL وPython وPower BI وTableau ومستودعات البيانات (Snowflake/BigQuery)",
    metricExamplesEn: "metrics like dataset size, query performance gains, model accuracy, or decisions enabled",
    metricExamplesAr: "مقاييس مثل حجم البيانات، تحسين أداء الاستعلامات، دقة النماذج، أو عدد القرارات المدعومة",
  },
  {
    id: "marketing",
    labelEn: "Marketing", labelAr: "التسويق",
    keywords: [
      "marketing", "brand", "seo", "sem", "content", "social media",
      "campaign", "growth", "digital marketing", "copywriter", "influencer",
      "google ads", "meta ads", "hubspot",
      "تسويق", "علامة تجارية", "حملات", "محتوى", "سوشيال",
    ],
    toolExamplesEn: "tools like Google Analytics, Meta Ads Manager, SEO platforms (Ahrefs/SEMrush), HubSpot, or Mailchimp",
    toolExamplesAr: "أدوات مثل Google Analytics وMeta Ads وAhrefs/SEMrush وHubSpot أو Mailchimp",
    metricExamplesEn: "metrics like conversion rate, CTR, reach, campaign ROI, or CAC reduction",
    metricExamplesAr: "مقاييس مثل معدل التحويل، CTR، الوصول، ROI للحملات، أو خفض CAC",
  },
  {
    id: "sales",
    labelEn: "Sales / Business Development", labelAr: "المبيعات وتطوير الأعمال",
    keywords: [
      "sales", "account executive", "business development", "bdm", "account manager",
      "pre-sales", "presales", "salesforce", "crm", "pipeline", "quota",
      "مبيعات", "تطوير أعمال", "مندوب مبيعات",
    ],
    toolExamplesEn: "CRM platforms (Salesforce, HubSpot, Zoho) and sales enablement or prospecting tools",
    toolExamplesAr: "منصات CRM (Salesforce أو HubSpot أو Zoho) وأدوات تمكين المبيعات والاستهداف",
    metricExamplesEn: "metrics like revenue closed, quota attainment %, deal size, or pipeline generated",
    metricExamplesAr: "مقاييس مثل الإيرادات المحققة، نسبة تحقيق الهدف، متوسط حجم الصفقة، أو حجم pipeline",
  },
  {
    id: "finance",
    labelEn: "Finance", labelAr: "المالية",
    keywords: [
      "finance", "financial analyst", "investment", "banking", "treasury",
      "cfa", "financial model", "forecasting", "budget", "equity", "portfolio",
      "مالية", "محلل مالي", "استثمار", "بنوك", "ميزانية",
    ],
    toolExamplesEn: "Excel (advanced), Power BI, SAP, Oracle Financials, or financial modeling tools",
    toolExamplesAr: "Excel متقدم، Power BI، SAP، Oracle Financials، أو أدوات النمذجة المالية",
    metricExamplesEn: "metrics like cost savings, budget managed, forecast accuracy, or ROI delivered",
    metricExamplesAr: "مقاييس مثل وفورات التكلفة، الميزانية المُدارة، دقة التوقعات، أو ROI المحقق",
  },
  {
    id: "accounting",
    labelEn: "Accounting / Audit", labelAr: "المحاسبة والتدقيق",
    keywords: [
      "accountant", "accounting", "audit", "auditor", "bookkeeping",
      "tax", "vat", "ifrs", "gaap", "reconciliation", "quickbooks", "sage",
      "محاسب", "محاسبة", "تدقيق", "مراجع حسابات", "ضريبة",
    ],
    toolExamplesEn: "tools like QuickBooks, Xero, SAP, Oracle, or audit software; add IFRS/GAAP knowledge",
    toolExamplesAr: "أدوات مثل QuickBooks وXero وSAP وOracle أو برامج التدقيق، مع معرفة IFRS/GAAP",
    metricExamplesEn: "metrics like accounts reconciled, audit findings resolved, or close-cycle time reduced",
    metricExamplesAr: "مقاييس مثل الحسابات المسوّاة، نتائج التدقيق المعالجة، أو تقليل زمن إقفال الحسابات",
  },
  {
    id: "hr",
    labelEn: "HR / Talent", labelAr: "الموارد البشرية",
    keywords: [
      "human resources", "hr ", "recruiter", "recruitment", "talent",
      "onboarding", "people operations", "compensation", "benefits", "hris",
      "workday", "bamboohr",
      "موارد بشرية", "توظيف", "استقطاب", "تأهيل",
    ],
    toolExamplesEn: "HRIS/ATS platforms (Workday, BambooHR, SuccessFactors) or L&D and performance tools",
    toolExamplesAr: "أنظمة HRIS/ATS مثل Workday أو BambooHR أو SuccessFactors وأدوات التدريب والأداء",
    metricExamplesEn: "metrics like hires made, time-to-fill, retention rate, or eNPS improvements",
    metricExamplesAr: "مقاييس مثل عدد التعيينات، زمن شغل الوظائف، معدل الاحتفاظ، أو تحسن eNPS",
  },
  {
    id: "supply_chain",
    labelEn: "Supply Chain / Logistics", labelAr: "سلاسل الإمداد واللوجستيات",
    keywords: [
      "supply chain", "logistics", "procurement", "warehouse", "inventory",
      "shipping", "freight", "fulfillment", "erp", "sap", "oracle ebs",
      "demand planning", "purchasing",
      "سلسلة الإمداد", "لوجستيات", "مشتريات", "مستودع", "مخزون", "شحن",
    ],
    toolExamplesEn: "tools like SAP, Oracle ERP, Power BI, demand planning systems, or WMS/TMS platforms",
    toolExamplesAr: "أدوات مثل SAP وOracle ERP وPower BI وأنظمة تخطيط الطلب أو منصات WMS/TMS",
    metricExamplesEn: "metrics like shipments handled, on-time delivery %, inventory reduction, or cost savings",
    metricExamplesAr: "مقاييس مثل عدد الشحنات، نسبة التسليم في الوقت، خفض المخزون، أو وفورات التكلفة",
  },
  {
    id: "operations",
    labelEn: "Operations", labelAr: "العمليات",
    keywords: [
      "operations manager", "operations", "project manager", "pmp", "prince2",
      "process improvement", "lean", "six sigma", "continuous improvement",
      "عمليات", "إدارة مشاريع", "تحسين عمليات",
    ],
    toolExamplesEn: "tools like Asana, Jira, MS Project, Power BI, or Lean/Six Sigma methodologies",
    toolExamplesAr: "أدوات مثل Asana وJira وMS Project وPower BI أو منهجيات Lean/Six Sigma",
    metricExamplesEn: "metrics like cycle time reduction, throughput gains, cost per unit, or SLA attainment",
    metricExamplesAr: "مقاييس مثل تقليل زمن الدورة، زيادة الإنتاجية، تكلفة الوحدة، أو تحقيق SLA",
  },
  {
    id: "customer_support",
    labelEn: "Customer Support", labelAr: "خدمة العملاء",
    keywords: [
      "customer support", "customer service", "customer success",
      "help desk", "helpdesk", "call center", "contact center",
      "zendesk", "intercom", "freshdesk", "csat", "nps",
      "خدمة العملاء", "دعم العملاء", "مركز اتصال",
    ],
    toolExamplesEn: "tools like Zendesk, Intercom, Freshdesk, or Salesforce Service Cloud",
    toolExamplesAr: "أدوات مثل Zendesk وIntercom وFreshdesk أو Salesforce Service Cloud",
    metricExamplesEn: "metrics like tickets resolved, response time, first-contact resolution, or CSAT/NPS",
    metricExamplesAr: "مقاييس مثل عدد التذاكر المعالجة، زمن الاستجابة، نسبة الحل من أول اتصال، أو CSAT/NPS",
  },
  {
    id: "healthcare",
    labelEn: "Healthcare", labelAr: "الرعاية الصحية",
    keywords: [
      "nurse", "physician", "doctor", "clinical", "patient", "hospital",
      "pharmacy", "pharmacist", "medical", "emr", "epic", "cerner",
      "ممرض", "طبيب", "صيدلي", "مستشفى", "رعاية", "مريض",
    ],
    toolExamplesEn: "EMR/EHR systems (Epic, Cerner), clinical protocols, or relevant certifications (BLS/ACLS)",
    toolExamplesAr: "أنظمة EMR/EHR مثل Epic وCerner والبروتوكولات الإكلينيكية وشهادات BLS/ACLS",
    metricExamplesEn: "metrics like patients served, procedures performed, readmission rate, or quality scores",
    metricExamplesAr: "مقاييس مثل عدد المرضى، الإجراءات المنفذة، نسبة إعادة الإدخال، أو درجات الجودة",
  },
  {
    id: "education",
    labelEn: "Education / Teaching", labelAr: "التعليم والتدريس",
    keywords: [
      "teacher", "instructor", "professor", "lecturer", "tutor",
      "curriculum", "classroom", "lms", "moodle", "blackboard", "canvas",
      "معلم", "مدرس", "أستاذ", "منهج", "تدريس",
    ],
    toolExamplesEn: "LMS platforms (Moodle, Canvas, Blackboard), curriculum design, or assessment tools",
    toolExamplesAr: "منصات LMS مثل Moodle وCanvas وBlackboard، وتصميم المناهج وأدوات التقييم",
    metricExamplesEn: "metrics like students taught, pass-rate improvement, course rating, or program enrollment",
    metricExamplesAr: "مقاييس مثل عدد الطلاب، تحسن نسبة النجاح، تقييم المقرر، أو عدد المسجلين في البرنامج",
  },
  {
    id: "legal",
    labelEn: "Legal", labelAr: "القانون",
    keywords: [
      "lawyer", "attorney", "legal counsel", "paralegal", "litigation",
      "contract", "compliance", "regulatory", "corporate law",
      "محامي", "قانوني", "مستشار قانوني", "تقاضي", "امتثال",
    ],
    toolExamplesEn: "legal research platforms (LexisNexis, Westlaw), contract management, or compliance tools",
    toolExamplesAr: "منصات البحث القانوني (LexisNexis, Westlaw) وأنظمة إدارة العقود وأدوات الامتثال",
    metricExamplesEn: "metrics like cases handled, contracts reviewed, settlement value, or risk reduction",
    metricExamplesAr: "مقاييس مثل القضايا المُدارة، العقود المُراجعة، قيمة التسويات، أو تقليل المخاطر",
  },
  {
    id: "design",
    labelEn: "Design / UX", labelAr: "التصميم وتجربة المستخدم",
    keywords: [
      "designer", "ux", "ui/ux", "product designer", "graphic designer",
      "figma", "sketch", "adobe", "photoshop", "illustrator", "indesign",
      "مصمم", "تصميم جرافيك", "تجربة مستخدم",
    ],
    toolExamplesEn: "tools like Figma, Sketch, Adobe Creative Suite, or prototyping and research platforms",
    toolExamplesAr: "أدوات مثل Figma وSketch وAdobe Creative Suite ومنصات النماذج الأولية والأبحاث",
    metricExamplesEn: "metrics like usability-test outcomes, conversion-rate lifts, design system adoption, or task-completion gains",
    metricExamplesAr: "مقاييس مثل نتائج اختبارات الاستخدام، تحسن معدل التحويل، تبني نظام التصميم، أو زيادة إتمام المهام",
  },
  {
    id: "construction",
    labelEn: "Construction / Engineering", labelAr: "الإنشاءات والهندسة",
    keywords: [
      "civil engineer", "construction", "contractor", "site engineer",
      "architect", "autocad", "revit", "bim", "primavera", "hse",
      "مهندس مدني", "إنشاءات", "مقاول", "معماري",
    ],
    toolExamplesEn: "tools like AutoCAD, Revit, BIM, Primavera P6, or MS Project and HSE standards",
    toolExamplesAr: "أدوات مثل AutoCAD وRevit وBIM وPrimavera P6 وMS Project ومعايير HSE",
    metricExamplesEn: "metrics like project value, schedule adherence, cost variance, or safety incidents avoided",
    metricExamplesAr: "مقاييس مثل قيمة المشروع، الالتزام بالجدول، انحراف التكلفة، أو تقليل الحوادث",
  },
  {
    id: "hospitality",
    labelEn: "Hospitality / F&B", labelAr: "الضيافة والأغذية",
    keywords: [
      "hotel", "hospitality", "restaurant", "chef", "food and beverage",
      "front office", "concierge", "opera pms", "barista",
      "فندق", "ضيافة", "مطعم", "شيف", "أغذية",
    ],
    toolExamplesEn: "tools like Opera PMS, POS systems, or reservation/booking platforms; add service certifications",
    toolExamplesAr: "أدوات مثل Opera PMS وأنظمة POS ومنصات الحجز، مع شهادات خدمة الضيوف",
    metricExamplesEn: "metrics like guest satisfaction, covers served, occupancy rate, or revenue per room",
    metricExamplesAr: "مقاييس مثل رضا الضيوف، عدد الوجبات المقدمة، نسبة الإشغال، أو الإيراد لكل غرفة",
  },
]

const GENERAL_PROFILE: DomainProfile = {
  id: "general",
  labelEn: "General", labelAr: "عام",
  keywords: [],
  toolExamplesEn: "domain-relevant tools, platforms, certifications, or methodologies used in your field",
  toolExamplesAr: "أدوات أو منصات أو شهادات أو منهجيات شائعة في مجالك",
  metricExamplesEn: "metrics like volume handled, time saved, quality improvements, or cost/revenue impact",
  metricExamplesAr: "مقاييس مثل الحجم المُنجز، الوقت الموفر، تحسن الجودة، أو الأثر على التكلفة/الإيرادات",
}

function detectDomain(parsed: ParsedCV): DomainProfile {
  const titleBlob = norm(parsed.experience.map((e) => e.title).join(" "))
  const skillBlob = norm(parsed.skills.join(" "))
  const textBlob = norm(
    parsed.experience.flatMap((e) => e.bullets).join(" ") +
    " " +
    parsed.education.map((e) => `${e.degree} ${e.field ?? ""}`).join(" ")
  )

  let best: DomainProfile = GENERAL_PROFILE
  let bestScore = 0

  for (const profile of DOMAIN_PROFILES) {
    let score = 0
    for (const kw of profile.keywords) {
      const k = norm(kw)
      if (titleBlob.includes(k)) score += 3
      if (skillBlob.includes(k)) score += 2
      if (textBlob.includes(k)) score += 1
    }
    if (score > bestScore) {
      bestScore = score
      best = profile
    }
  }

  // Threshold: require meaningful signal or fall back to general.
  return bestScore >= 2 ? best : GENERAL_PROFILE
}

// ─── Fix generator ────────────────────────────────────────────────────────────
//
// Profession-agnostic. Uses detectDomain() to inject concrete, field-specific
// examples instead of assuming every CV is from a software engineer.
// Same CV → same domain → same fixes (fully deterministic).

function buildFixes(
  scores: Omit<CVScores, "issues" | "fixes" | "overallScore">,
  parsed: ParsedCV
): CVFix[] {
  const fixes: CVFix[] = []
  const profile = detectDomain(parsed)

  // 1) Measurable outcomes — examples adapt to domain.
  if (scores.contentScore < 60) {
    const allBullets = parsed.experience.flatMap((e) => e.bullets)
    const noMetric = allBullets.filter((b) => !hasMetric(b)).length
    if (noMetric > 0) {
      fixes.push({
        issue: "Bullets lack measurable outcomes",
        fix: `Add numbers to ${noMetric} bullet points — ${profile.metricExamplesEn}.`,
        fixAr: `أضف أرقاماً لـ ${noMetric} نقطة — ${profile.metricExamplesAr}.`,
        priority: "high",
        impact: 12,
      })
    }
  }

  // 2) Professional summary — generic, universal.
  if (!parsed.summary && !parsed.summaryAr) {
    fixes.push({
      issue: "No professional summary",
      fix: "Add a 2–4 sentence summary at the top covering role, years of experience, key strengths, and target.",
      fixAr: "أضف ملخصاً من 2–4 جمل في الأعلى يشمل الدور وسنوات الخبرة ونقاط القوة والهدف.",
      priority: "high",
      impact: 10,
    })
  }

  // 3) Skills section — domain-specific tool examples (no tech bias).
  if (parsed.skills.length < 10) {
    const need = 10 - parsed.skills.length
    fixes.push({
      issue: "Skills section too short",
      fix: `Add ${need}+ more relevant skills — e.g. ${profile.toolExamplesEn}.`,
      fixAr: `أضف ${need}+ مهارة إضافية — مثلاً ${profile.toolExamplesAr}.`,
      priority: "high",
      impact: 8,
    })
  }

  // 4) Skills breadth — fires when diverse tool coverage is weak, still domain-aware.
  if (scores.keywordScore < 55 && parsed.skills.length >= 5) {
    fixes.push({
      issue: "Skills lack breadth for your field",
      fix: `Broaden your toolkit — add ${profile.toolExamplesEn}.`,
      fixAr: `وسّع أدواتك — أضف ${profile.toolExamplesAr}.`,
      priority: "medium",
      impact: 7,
    })
  }

  // 5) Roles without bullets.
  const noBullets = parsed.experience.filter((e) => e.bullets.length === 0).length
  if (noBullets > 0) {
    fixes.push({
      issue: `${noBullets} role(s) without bullet points`,
      fix: "Add 3–5 bullet points per role, each starting with an action verb and showing a measurable outcome.",
      fixAr: "أضف 3–5 نقاط لكل وظيفة، كل نقطة تبدأ بفعل إنجاز وتُظهر نتيجة قابلة للقياس.",
      priority: "high",
      impact: 15,
    })
  }

  // 6) Experience depth — branch junior vs mid/senior, never tech-biased.
  if (scores.experienceScore < 60 && parsed.experience.length > 0) {
    const years = estimateYears(parsed.experience)
    if (years < 2) {
      fixes.push({
        issue: "Early-career profile needs more depth",
        fix: "Add projects, internships, volunteer work, or academic achievements to strengthen your profile.",
        fixAr: "أضف مشاريع أو تدريباً أو عملاً تطوعياً أو إنجازات أكاديمية لتعزيز ملفك.",
        priority: "high",
        impact: 10,
      })
    } else {
      fixes.push({
        issue: "Experience section lacks impact",
        fix: "Highlight impact within your current roles by adding measurable outcomes and clear responsibilities.",
        fixAr: "أبرز الأثر في أدوارك الحالية بإضافة نتائج قابلة للقياس ومسؤوليات واضحة.",
        priority: "high",
        impact: 10,
      })
    }
  }

  // 7) Saudi-market signal.
  if (scores.saudiMarketScore < 60) {
    fixes.push({
      issue: "Weak Saudi market signal",
      fix: "Mention Saudi employers, cities, Vision 2030 projects, or Arabic proficiency where accurate.",
      fixAr: "اذكر أصحاب عمل سعوديين أو مدناً أو مشاريع رؤية 2030 أو إتقان العربية عند الصحة.",
      priority: "medium",
      impact: 6,
    })
  }

  // 8) Contact info.
  if (!parsed.email || !parsed.phone) {
    fixes.push({
      issue: "Missing contact info",
      fix: "Add email and phone at the top for ATS parsers and recruiters.",
      fixAr: "أضف الإيميل والهاتف في الأعلى ليقرأها ATS والمسؤول عن التوظيف.",
      priority: "high",
      impact: 5,
    })
  }

  return fixes.slice(0, 6)
}

// ─── Public service ───────────────────────────────────────────────────────────

export interface ScoreOptions {
  /** Optional JD keywords for targeted keyword match. */
  jdKeywords?: string[]
  /** Reserved: future AI enhancement of issues/fixes text. No numeric effect. */
  useAI?: boolean
}

export class ScoringService {
  /**
   * Rule-based deterministic score. Fast (<5ms typical), no network, no tokens.
   */
  async score(parsed: ParsedCV, opts: ScoreOptions = {}): Promise<CVScores> {
    const ats = scoreATS(parsed)
    const structure = scoreStructure(parsed)
    const content = scoreContent(parsed)
    const keyword = scoreKeyword(parsed, opts.jdKeywords)
    const experience = scoreExperience(parsed)
    const saudi = scoreSaudi(parsed)

    const overall = Math.round(
      ats.score * WEIGHTS.ats +
      structure.score * WEIGHTS.structure +
      content.score * WEIGHTS.content +
      keyword.score * WEIGHTS.keyword +
      experience.score * WEIGHTS.experience +
      saudi.score * WEIGHTS.saudi
    )

    // Aggregate, dedupe by message, prioritize by severity
    const severityRank: Record<CVIssue["severity"], number> = {
      critical: 0, high: 1, medium: 2, low: 3,
    }
    const allIssues = [
      ...ats.issues,
      ...structure.issues,
      ...content.issues,
      ...keyword.issues,
      ...experience.issues,
      ...saudi.issues,
    ]
      .sort((a, b) => severityRank[a.severity] - severityRank[b.severity])
      .slice(0, 8)

    const scoresCore = {
      atsScore: ats.score,
      structureScore: structure.score,
      contentScore: content.score,
      keywordScore: keyword.score,
      experienceScore: experience.score,
      roleFitScore: 0,
      saudiMarketScore: saudi.score,
    }

    const fixes = buildFixes(scoresCore, parsed)

    return {
      ...scoresCore,
      overallScore: clamp(overall),
      issues: allIssues,
      fixes,
    }
  }
}

export const scoringService = new ScoringService()
