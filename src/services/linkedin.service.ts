/**
 * LinkedInService — analyzes LinkedIn profiles.
 *
 * Architecture (2026-04-15 refactor):
 *
 *   ┌────────────────┐   parse    ┌───────────────────┐
 *   │ pasted text    │ ─────────▶ │ LinkedInParsedProf │
 *   └────────────────┘   regex    └───────────────────┘
 *                                          │
 *                           deterministic  ▼
 *                          ┌───────────────────────────┐
 *                          │ scoreLinkedInRuleBased()   │  ← SOURCE OF TRUTH
 *                          │   → score, subScores,      │    numeric score
 *                          │     rule issues/suggestions│    feeds employability
 *                          └───────────────────────────┘
 *                                          │ weak sections only
 *                                          ▼
 *                          ┌───────────────────────────┐
 *                          │ Claude enhancement (opt.)  │  ← UX TEXT ONLY
 *                          │   tool_use structured JSON │    never affects score
 *                          │   + TTL cache              │
 *                          └───────────────────────────┘
 *
 * Failure semantics:
 *   • Claude fails / times out / returns empty  → return rule-based result,
 *     enhancement = null, deterministic fallback issues/suggestions stand.
 *   • Profile text too short                     → throws (caller shows form error).
 *   • No pasted text at all                      → caller passes "" and gets
 *     score = 0 via the upstream employability path; this service is not called.
 */

import { generateWithTool } from "@/lib/claude"
import { parseLinkedInText } from "./linkedin-parser"
import {
  scoreLinkedInRuleBased,
  weakSections,
  SCORING_VERSION,
} from "./linkedin-scoring"
import { buildCacheKey, getCached, setCached } from "./linkedin-cache"
import type {
  LinkedInAnalysisResult,
  LinkedInEnhancement,
  LinkedInIssue,
  LinkedInSuggestion,
  LinkedInSubScores,
  LinkedInParsedProfile,
} from "@/types"

// ─── Claude tool schema (structured output) ──────────────────────────────────

const ENHANCEMENT_TOOL_SCHEMA = {
  type: "object",
  properties: {
    issues: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        properties: {
          section: { type: "string" },
          problem: { type: "string" },
          severity: { type: "string", enum: ["critical", "high", "medium", "low"] },
        },
        required: ["section", "problem", "severity"],
      },
    },
    suggestions: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        properties: {
          section: { type: "string" },
          current: { type: "string" },
          rewrite: { type: "string" },
          reason: { type: "string" },
        },
        required: ["section", "rewrite", "reason"],
      },
    },
    improvedHeadline: { type: "string" },
    improvedAbout: { type: "string" },
    sectionAdvice: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        properties: {
          section: { type: "string" },
          advice: { type: "string" },
        },
        required: ["section", "advice"],
      },
    },
  },
  required: ["issues", "suggestions", "sectionAdvice"],
} as const

function buildEnhancementPrompt(
  profileText: string,
  parsed: LinkedInParsedProfile,
  subScores: LinkedInSubScores,
  weak: string[]
): string {
  // Truncate pasted text to keep tokens bounded.
  const trimmed = profileText.slice(0, 6000)
  return `
أنت مستشار LinkedIn متخصص في سوق العمل السعودي.

تم حساب الدرجة الرقمية مسبقاً بخوارزمية deterministic — لا تُرجع أي درجة رقمية.
مهمتك فقط: تحسين صياغة المستخدم وتقديم نصائح عملية للأقسام الضعيفة.

**مهم جداً: كل حقول الإخراج (problem, rewrite, reason, advice, improvedHeadline, improvedAbout)
يجب أن تكون باللغة العربية الفصحى. ممنوع الإنجليزي إلا لأسماء الأدوات/المنتجات (مثل Figma, LinkedIn).**

المجال المكتشف: ${parsed.domain}

الدرجات الفرعية (للسياق فقط، لا تُعدها في الإخراج):
  العنوان: ${subScores.headline}/20
  النبذة: ${subScores.about}/20
  الخبرة: ${subScores.experience}/25
  المهارات: ${subScores.skills}/10
  التعليم: ${subScores.education}/5
  اكتمال الملف: ${subScores.completeness}/10
  الصلة بالسوق السعودي: ${subScores.saudiRelevance}/10

الأقسام الضعيفة (ركّز نصائحك هنا): ${weak.join(", ") || "(لا يوجد — تحسين عام فقط)"}

نص البروفايل:
<<<
${trimmed}
>>>

إرشادات:
  • كن محدداً وقابلاً للتنفيذ — استشهد بمحتوى المستخدم الفعلي.
  • إذا كانت النبذة ضعيفة، أرجع improvedAbout بإعادة كتابة ملموسة بالعربية.
  • إذا كان العنوان ضعيفاً، أرجع improvedHeadline (≤ 180 حرف، بالعربية).
  • راعِ السياق ثنائي اللغة (عربي/إنجليزي) عند الحاجة.
  • ذكر رؤية 2030 اختياري — لا تفرضه.

استدعِ أداة \`linkedin_enhancement\` بإخراجك المهيكل.
`.trim()
}

// ─── Merging rule + AI output ────────────────────────────────────────────────

function mergeEnhancement(
  ruleIssues: LinkedInIssue[],
  ruleSuggestions: LinkedInSuggestion[],
  enh: LinkedInEnhancement | null
): { issues: LinkedInIssue[]; suggestions: LinkedInSuggestion[] } {
  if (!enh) return { issues: ruleIssues, suggestions: ruleSuggestions }

  const aiIssues: LinkedInIssue[] = (enh.issues ?? []).map((i) => ({
    ...i,
    source: "ai" as const,
  }))
  const aiSuggestions: LinkedInSuggestion[] = (enh.suggestions ?? []).map((s) => ({
    ...s,
    source: "ai" as const,
  }))

  // Dedupe by section+problem / section+rewrite.
  const issueKey = (i: LinkedInIssue) => `${i.section}|${i.problem.slice(0, 60)}`
  const suggKey = (s: LinkedInSuggestion) => `${s.section}|${s.rewrite.slice(0, 60)}`

  const seenI = new Set(ruleIssues.map(issueKey))
  const seenS = new Set(ruleSuggestions.map(suggKey))

  const issues = [...ruleIssues]
  for (const i of aiIssues) if (!seenI.has(issueKey(i))) issues.push(i)

  const suggestions = [...ruleSuggestions]
  for (const s of aiSuggestions) if (!seenS.has(suggKey(s))) suggestions.push(s)

  const sevRank = { critical: 0, high: 1, medium: 2, low: 3 } as const
  issues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity])

  return { issues: issues.slice(0, 10), suggestions: suggestions.slice(0, 8) }
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class LinkedInService {
  /**
   * Analyze a LinkedIn profile.
   *
   * @param url          user-provided LinkedIn URL (stored, not fetched)
   * @param profileText  pasted profile content (min 100 chars)
   */
  async analyze(url: string, profileText: string): Promise<LinkedInAnalysisResult> {
    if (!profileText || profileText.trim().length < 100) {
      throw new Error(
        "Profile text is too short. Please paste your full LinkedIn profile content."
      )
    }

    // 1) Deterministic pipeline — always runs, never cached.
    const parsed = parseLinkedInText(profileText)
    const rule = scoreLinkedInRuleBased(profileText, parsed)

    // 2) AI enhancement — cached, optional, never affects numeric score.
    const cacheKey = buildCacheKey({
      url,
      profileText,
      scoringVersion: rule.scoringVersion,
    })

    let enhancement = getCached(cacheKey)
    let fromCache = !!enhancement

    if (!enhancement) {
      const weak = weakSections(rule.subScores)
      const prompt = buildEnhancementPrompt(profileText, parsed, rule.subScores, weak)

      const raw = await generateWithTool<{
        issues?: LinkedInEnhancement["issues"]
        suggestions?: LinkedInEnhancement["suggestions"]
        improvedHeadline?: string
        improvedAbout?: string
        sectionAdvice?: LinkedInEnhancement["sectionAdvice"]
      }>(
        prompt,
        "linkedin_enhancement",
        "Return structured enhancement text for a LinkedIn profile. Does NOT return any numeric score.",
        ENHANCEMENT_TOOL_SCHEMA
      )

      if (raw) {
        enhancement = {
          issues: raw.issues ?? [],
          suggestions: raw.suggestions ?? [],
          improvedHeadline: raw.improvedHeadline ?? null,
          improvedAbout: raw.improvedAbout ?? null,
          sectionAdvice: raw.sectionAdvice ?? [],
        }
        setCached(cacheKey, enhancement)
      }
    }

    const merged = mergeEnhancement(rule.issues, rule.suggestions, enhancement)

    return {
      score: rule.score,
      subScores: rule.subScores,
      issues: merged.issues,
      suggestions: merged.suggestions,
      enhancement,
      cached: fromCache,
      scoringVersion: rule.scoringVersion,
    }
  }
}

export const linkedInService = new LinkedInService()
export { SCORING_VERSION }
