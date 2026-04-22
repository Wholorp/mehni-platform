/**
 * MatchService — compares a parsed CV against an extracted job description
 * Scoring is deterministic (set intersection + weighting).
 * Gemini provides human-readable explanations for each gap/strength.
 */

import { generateText } from "@/lib/claude"
import type { ParsedCV, ExtractedJobData, MatchAnalysis, GapItem } from "@/types"

// Canonicalize common skill name variants to a single form.
// Keep each rule one-directional to avoid lookup loops.
const SKILL_ALIASES: Record<string, string> = {
  "reactjs": "react", "react.js": "react", "react js": "react",
  "nodejs": "node", "node.js": "node", "node js": "node",
  "nextjs": "next", "next.js": "next",
  "vuejs": "vue", "vue.js": "vue",
  "ts": "typescript",
  "js": "javascript",
  "postgres": "postgresql",
  "k8s": "kubernetes",
  "gcp": "google cloud", "google cloud platform": "google cloud",
  "ms excel": "excel", "microsoft excel": "excel",
  "powerbi": "power bi",
  "ci/cd": "cicd", "ci cd": "cicd",
  "c sharp": "c#", "csharp": "c#",
  "c plus plus": "c++", "cpp": "c++",
  "odoo erp": "odoo", "oracle erp": "oracle",
}

export class MatchService {
  // Words stripped from token comparisons — they appear everywhere and add
  // no discriminating signal when deciding whether a JD skill matches a CV.
  private static STOPWORDS = new Set([
    // EN filler
    "and","or","the","a","an","of","to","in","on","for","with","at","by",
    "from","as","is","are","be","this","that",
    // EN noise nouns common in skill names
    "management","manager","system","systems","skills","skill","experience",
    "knowledge","ability","strong","good","basic","advanced","proficient",
    "familiar","working","team","work",
    // AR filler
    "و","في","من","على","إلى","مع","عن",
  ])

  private tokenize(text: string): string[] {
    if (!text) return []
    const cleaned = text.toLowerCase()
      .replace(/[^a-z0-9+#.\u0600-\u06FF\s]/g, " ")
      .replace(/\s+/g, " ").trim()
    if (!cleaned) return []
    return cleaned.split(" ").filter(
      (t) => t.length >= 2 && !MatchService.STOPWORDS.has(t)
    )
  }

  normalizeSkill(skill: string): string {
    // Convert non-alphanumeric separators (:/&/-/etc.) to spaces instead of
    // deleting them — otherwise "ERP: Oracle & Odoo" collapses into one
    // unsearchable phrase "erp oracle odoo".
    const base = skill.toLowerCase().trim().replace(/[^a-z0-9+#.\u0600-\u06FF\s]/g, " ")
    const collapsed = base.replace(/\s+/g, " ").trim()
    return SKILL_ALIASES[collapsed] ?? collapsed
  }

  /**
   * Build a TOKEN BAG from all CV text — not a phrase set. JD skills then
   * match if all their significant tokens appear in the bag (subset test),
   * which handles multi-word skills like "ERP systems" or "Supply Chain"
   * naturally and works for non-tech CVs too.
   */
  cvSkillSet(parsed: ParsedCV): Set<string> {
    const bag = new Set<string>()
    const add = (text: string | undefined | null) => {
      if (!text) return
      this.tokenize(text).forEach((t) => bag.add(t))
    }

    parsed.skills.forEach(add)
    parsed.softSkills?.forEach(add)
    add(parsed.summary)
    parsed.experience.forEach((exp) => {
      add(exp.title)
      exp.bullets.forEach(add)
    })
    parsed.education.forEach((ed) => {
      add(ed.degree)
      add(ed.field)
    })
    parsed.certifications?.forEach(add)
    return bag
  }

  /**
   * A JD skill is considered matched if all its significant tokens (len ≥ 2,
   * not stopwords) appear in the CV token bag.
   */
  skillMatchesBag(jdSkill: string, bag: Set<string>): boolean {
    const normalized = this.normalizeSkill(jdSkill)
    const tokens = this.tokenize(normalized)
    if (tokens.length === 0) return bag.has(normalized)
    return tokens.every((t) => bag.has(t))
  }

  computeMatchScore(
    cvSkills: Set<string>,
    jobSkills: string[]
  ): number {
    if (jobSkills.length === 0) return 50
    const matched = jobSkills.filter((s) => this.skillMatchesBag(s, cvSkills)).length
    return Math.round((matched / jobSkills.length) * 100)
  }

  async classifyGap(
    skill: string,
    cvSkills: Set<string>,
    cvText: string
  ): Promise<"exists_weak" | "exists_unclear" | "missing" | "requires_learning"> {
    const normalized = this.normalizeSkill(skill)

    if (this.skillMatchesBag(skill, cvSkills)) return "exists_weak"

    // Check if mentioned anywhere in full CV text (substring fallback)
    if (cvText.toLowerCase().includes(normalized)) return "exists_unclear"

    // Basic heuristic: if it's a transferable skill, mark as "requires_learning"
    const transferable = [
      "project management", "agile", "communication", "leadership",
      "teamwork", "problem solving", "إدارة المشاريع", "تواصل",
    ]
    if (transferable.some((t) => normalized.includes(t))) {
      return "requires_learning"
    }

    return "missing"
  }

  async analyze(
    parsed: ParsedCV,
    jobData: ExtractedJobData
  ): Promise<MatchAnalysis> {
    const cvSkills = this.cvSkillSet(parsed)
    const cvText = JSON.stringify(parsed).toLowerCase()

    const matchScore = this.computeMatchScore(cvSkills, jobData.skills)

    // Matched skills → strengths
    const matchedSkills = jobData.skills.filter((s) => this.skillMatchesBag(s, cvSkills))
    const missingSkills = jobData.skills.filter((s) => !this.skillMatchesBag(s, cvSkills))

    const strengths = matchedSkills.slice(0, 6).map((skill) => ({
      skill,
      explanation: `Found in your CV — strong match`,
      weight: 1,
    }))

    const gaps = missingSkills.slice(0, 6).map((skill) => ({
      skill,
      explanation: `Not clearly present in your CV`,
      weight: 1,
    }))

    // Gap analysis classification
    const gapAnalysis: MatchAnalysis["gapAnalysis"] = {
      exists_weak: [],
      exists_unclear: [],
      missing: [],
      requires_learning: [],
    }

    await Promise.all(
      missingSkills.map(async (skill) => {
        const category = await this.classifyGap(skill, cvSkills, cvText)
        const item: GapItem = {
          skill,
          context: `Required by job description`,
          recommendation: this.getRecommendation(category, skill),
        }
        gapAnalysis[category].push(item)
      })
    )

    return {
      matchScore,
      strengths,
      gaps,
      missingSkills,
      gapAnalysis,
    }
  }

  async extractJobData(jobDescription: string): Promise<ExtractedJobData> {
    const prompt = `
Analyze this job description and extract structured data.
Return ONLY what is explicitly stated — do not infer or add generic requirements.

Return JSON:
{
  "skills": ["explicit skill requirements from the JD"],
  "tools": ["specific tools/software mentioned"],
  "keywords": ["important keywords for ATS matching"],
  "seniority": "intern|junior|mid|senior|lead|executive",
  "responsibilities": ["main responsibilities listed"],
  "requiredExperience": "e.g. '3-5 years' or null",
  "industry": "industry sector or null"
}

JOB DESCRIPTION:
${jobDescription}
`.trim()

    const responseText = await generateText(prompt)
    const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
    const jsonString = jsonMatch ? jsonMatch[1] : responseText.trim()

    try {
      const parsed = JSON.parse(jsonString) as ExtractedJobData
      const jdLower = jobDescription.toLowerCase()
      const hasInJd = (s: string) => {
        const norm = s.toLowerCase().trim()
        if (jdLower.includes(norm)) return true
        const alias = SKILL_ALIASES[norm]
        return alias ? jdLower.includes(alias) : false
      }
      parsed.skills = (parsed.skills ?? []).filter(hasInJd)
      parsed.tools = (parsed.tools ?? []).filter(hasInJd)
      parsed.keywords = (parsed.keywords ?? []).filter(hasInJd)
      return parsed
    } catch {
      return {
        skills: [],
        tools: [],
        keywords: [],
        seniority: "mid",
        responsibilities: [],
      }
    }
  }

  private getRecommendation(
    category: string,
    skill: string
  ): string {
    switch (category) {
      case "exists_weak":
        return `Strengthen the way you present ${skill} in your experience bullets`
      case "exists_unclear":
        return `Make ${skill} more prominent — move it to the skills section`
      case "requires_learning":
        return `Consider taking a short course or certification in ${skill}`
      case "missing":
        return `${skill} is required for this role — prioritize learning it`
      default:
        return `Review your presentation of ${skill}`
    }
  }
}

export const matchService = new MatchService()
