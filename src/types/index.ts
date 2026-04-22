// ─── Dynamic CV Sections (Edit CV architecture, 2026-04-14) ──────────────────
// CVs vary wildly in shape. Instead of hard-coding sections in the schema,
// we store an ordered array of sections + a personal block in `parsedContent`.
// The legacy `ParsedCV` flat shape is still derived for back-compat with
// scoring/analysis code that already reads `experience`, `education`, etc.
// ────────────────────────────────────────────────────────────────────────────

export type SectionType =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "languages"
  | "awards"
  | "volunteer"
  | "interests"
  | "publications"
  | "custom"

export interface ProjectItem {
  name: string
  role?: string
  startDate?: string
  endDate?: string
  url?: string
  description?: string
  bullets?: string[]
}

export interface AwardItem {
  title: string
  issuer?: string
  date?: string
  description?: string
}

export interface VolunteerItem {
  role: string
  organization: string
  startDate?: string
  endDate?: string
  bullets?: string[]
}

export interface PublicationItem {
  title: string
  publisher?: string
  date?: string
  url?: string
}

export interface CertificationItem {
  name: string
  issuer?: string
  date?: string
  url?: string
}

export interface SkillsContent {
  groups?: Array<{ label: string; items: string[] }>
  items?: string[] // simple flat list when no grouping
}

/** Single section in the editor. `items` shape depends on `type`. */
export interface CVSection {
  id: string
  type: SectionType
  title: string
  order: number
  visible: boolean
  /** text-based section payload (summary, custom-text, interests-as-text) */
  content?: string
  /** list-based section payload — type depends on `type` */
  items?: unknown[]
}

export interface CVPersonal {
  name: string
  nameAr?: string
  email?: string
  phone?: string
  location?: string
  linkedin?: string
}

// ─── Design settings (presentation layer, fully independent of content) ─────
// Uploaded CVs are normalized into CVDoc.sections (content). How those
// sections *look* is controlled here — template choice, font, spacing, etc.
// Editing content NEVER mutates design and vice-versa.

export type TemplateId = "ats-classic" | "ats-modern" | "ats-compact"
export type FontChoice = "inter" | "source-sans" | "georgia" | "times"
export type SpacingDensity = "compact" | "comfortable" | "spacious"
export type HeaderStyle = "centered" | "left" | "two-column"
export type DividerStyle = "line" | "dot" | "none"

export interface DesignSettings {
  font: FontChoice
  spacing: SpacingDensity
  headerStyle: HeaderStyle
  dividerStyle: DividerStyle
  accentColor?: string // hex, optional
}

export const DEFAULT_DESIGN: DesignSettings = {
  font: "inter",
  spacing: "comfortable",
  headerStyle: "centered",
  dividerStyle: "line",
}

export const DEFAULT_TEMPLATE_ID: TemplateId = "ats-classic"

/** Stored in `CV.parsedContent` from now on. Keeps legacy fields for
 * back-compat — scoring/analysis still read `experience`, `skills` etc.
 *
 * Architecture note: `personal` + `sections` = CONTENT layer.
 * `templateId` + `design` = PRESENTATION layer. They're edited in
 * separate tabs and serialize/deserialize independently. */
export interface CVDoc extends ParsedCV {
  personal?: CVPersonal
  sections?: CVSection[]
  templateId?: TemplateId
  design?: DesignSettings
}

// ─── Parsed CV Structure (legacy flat shape, still rendered) ─────────────────

export interface ParsedCV {
  name: string
  nameAr?: string
  email?: string
  phone?: string
  location?: string
  linkedin?: string
  summary?: string
  summaryAr?: string
  experience: WorkExperience[]
  education: Education[]
  skills: string[]
  softSkills?: string[]
  certifications: string[]
  languages: Language[]
}

export interface WorkExperience {
  title: string
  company: string
  location?: string
  startDate: string
  endDate?: string
  isCurrent?: boolean
  bullets: string[]
}

export interface Education {
  degree: string
  field?: string
  institution: string
  location?: string
  startDate?: string
  endDate?: string
  gpa?: string
}

export interface Language {
  name: string
  level: "native" | "fluent" | "advanced" | "intermediate" | "basic"
}

// ─── CV Scores ────────────────────────────────────────────────────────────────

export interface CVScores {
  atsScore: number
  structureScore: number
  contentScore: number
  keywordScore: number
  experienceScore: number
  roleFitScore: number
  saudiMarketScore: number
  overallScore: number
  issues: CVIssue[]
  fixes: CVFix[]
}

export interface CVIssue {
  type: "ats" | "structure" | "content" | "keyword" | "saudi"
  severity: "critical" | "high" | "medium" | "low"
  message: string
  messageAr?: string
}

export interface CVFix {
  issue: string
  fix: string
  fixAr?: string
  priority: "high" | "medium" | "low"
  impact: number // estimated score improvement
}

export interface ScoreHistoryEntry {
  score: number
  date: string
  reason: string
}

// ─── Job Data ─────────────────────────────────────────────────────────────────

export interface ExtractedJobData {
  skills: string[]
  tools: string[]
  keywords: string[]
  seniority: "intern" | "junior" | "mid" | "senior" | "lead" | "executive"
  responsibilities: string[]
  requiredExperience?: string
  industry?: string
}

// ─── Match Result ─────────────────────────────────────────────────────────────

export interface MatchAnalysis {
  matchScore: number
  strengths: MatchItem[]
  gaps: MatchItem[]
  missingSkills: string[]
  gapAnalysis: GapAnalysis
}

export interface MatchItem {
  skill: string
  explanation: string
  weight: number
}

export interface GapAnalysis {
  exists_weak: GapItem[]
  exists_unclear: GapItem[]
  missing: GapItem[]
  requires_learning: GapItem[]
}

export interface GapItem {
  skill: string
  context: string
  recommendation: string
}

// ─── Tailored CV ──────────────────────────────────────────────────────────────

export interface TailoredCVContent {
  summary: string
  experience: WorkExperience[]
  skills: string[]
  keywords_injected: string[]
  ats_improvements: string[]
  changes_made: string[]
  derived_skills_added?: string[]
  match_before?: number
  match_after?: number
}

// ─── LinkedIn Analysis ────────────────────────────────────────────────────────
// Architecture (2026-04-15 refactor):
//   • Numeric `score` + `subScores` are DETERMINISTIC, rule-based.
//     They are the single source of truth for employability math.
//   • `issues` / `suggestions` / `enhancement` are AI-enriched UX text only.
//     Claude never decides the numeric score. If Claude fails, rule-based
//     output + deterministic fallback issues/suggestions are returned.
// ────────────────────────────────────────────────────────────────────────────

export interface LinkedInSubScores {
  headline: number       // out of 20
  about: number          // out of 20
  experience: number     // out of 25
  skills: number         // out of 10
  education: number      // out of 5
  completeness: number   // out of 10
  saudiRelevance: number // out of 10
}

export interface LinkedInParsedProfile {
  headline: string | null
  about: string | null
  experience: LinkedInExperienceEntry[]
  skills: string[]
  education: LinkedInEducationEntry[]
  certifications: string[]
  languages: string[]
  hasRecommendations: boolean
  hasFeatured: boolean
  hasContact: boolean
  /** Rough detected domain label ("software", "marketing", "finance", "generic"…). */
  domain: string
}

export interface LinkedInExperienceEntry {
  title: string | null
  company: string | null
  dates: string | null
  description: string
  bulletCount: number
  hasMetric: boolean
}

export interface LinkedInEducationEntry {
  institution: string | null
  degree: string | null
  dates: string | null
}

export interface LinkedInAnalysisResult {
  /** Deterministic rule-based overall score 0–100. */
  score: number
  /** Deterministic breakdown by category. */
  subScores: LinkedInSubScores
  /** Merged list: rule-based issues (always present) + AI-enriched (if available). */
  issues: LinkedInIssue[]
  /** Merged list: rule-based suggestions + AI rewrites (if available). */
  suggestions: LinkedInSuggestion[]
  /** Extra AI-only output. Null if enhancement unavailable/failed. */
  enhancement: LinkedInEnhancement | null
  /** True if the issues/suggestions for this profile came from cache. */
  cached: boolean
  /** Scoring rubric version — bump when rules change to invalidate caches. */
  scoringVersion: string
}

export interface LinkedInIssue {
  section: string
  problem: string
  severity: "critical" | "high" | "medium" | "low"
  /** "rule" = deterministic finding, "ai" = Claude-generated phrasing. */
  source: "rule" | "ai"
}

export interface LinkedInSuggestion {
  section: string
  current?: string
  rewrite: string
  reason: string
  source: "rule" | "ai"
}

/** AI enhancement — NEVER feeds numeric score. UX text only. */
export interface LinkedInEnhancement {
  issues: Array<Omit<LinkedInIssue, "source">>
  suggestions: Array<Omit<LinkedInSuggestion, "source">>
  improvedHeadline: string | null
  improvedAbout: string | null
  sectionAdvice: Array<{ section: string; advice: string }>
}

// ─── Recommendations ─────────────────────────────────────────────────────────

export interface CertificationRecommendation {
  id: string
  name: string
  nameAr?: string
  provider: string
  url?: string
  why: string
  impact: number // estimated score improvement
  priority: "urgent" | "high" | "medium" | "low"
  skills: string[]
  level?: string
  saudiRelevance: number
}

// ─── Employability Score ──────────────────────────────────────────────────────

export interface EmployabilityResult {
  score: number
  cvScore: number
  linkedinScore: number | null
  skillsScore: number
  certScore: number
  blockers: Blocker[]
  improvementPlan: ImprovementPlan
  careerPaths: CareerPathRecommendation[]
}

export type CareerPathConfidence = "verified" | "build_toward"

export interface CareerPathSignal {
  label: string
  weight: number
  matched: boolean
}

export interface CareerPathRecommendation {
  id: string
  nameAr: string
  nameEn: string
  confidence: CareerPathConfidence
  matchPercent: number          // 0-100, transparent
  matchedWeight: number          // points earned
  totalWeight: number            // points possible
  reasonAr: string
  evidenceFoundAr: string[]
  missingAr: string[]
  nextStepsAr: string[]          // 1-3 actionable steps
  signals: CareerPathSignal[]    // breakdown for transparency
  source?: "curated" | "ai-generated"
}

export interface Blocker {
  title: string
  description: string
  impact: "high" | "medium" | "low"
  fix: string
}

export interface ImprovementPlan {
  next24h: ActionItem[]
  next7days: ActionItem[]
  next30days: ActionItem[]
}

export interface ActionItem {
  taskAr: string
  task?: string
  estimatedImpact: number
  category: "cv" | "skills" | "linkedin" | "certification" | "networking"
}

// ─── API Response Wrappers ────────────────────────────────────────────────────

export interface ApiResponse<T> {
  data?: T
  error?: string
  message?: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}
