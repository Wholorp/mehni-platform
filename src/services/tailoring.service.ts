/**
 * TailoringService — rewrites existing CV content to match a job description.
 *
 * Rules (permissive-but-honest):
 * - May REORDER + REWRITE bullets to inject JD keywords when the candidate
 *   actually has the underlying skill/experience in the original CV text.
 * - May ADD a skill to the skills LIST if it appears in bullets/summary/
 *   certifications/education — we're just surfacing what's already there.
 * - May NOT invent new companies, titles, dates, degrees, or numeric metrics.
 * - May NOT add skills that are completely absent from CV text.
 */

import { generateText } from "@/lib/claude"
import type { ParsedCV, ExtractedJobData, TailoredCVContent } from "@/types"

export class TailoringService {
  async tailor(
    parsed: ParsedCV,
    jobData: ExtractedJobData,
    jobTitle: string
  ): Promise<TailoredCVContent> {
    const prompt = `
You are an expert CV writer. REWRITE and OPTIMIZE the candidate's existing CV to match the target job.

WHAT YOU CAN DO (honest tailoring):
- Reorder skills so JD-relevant ones appear first.
- Rewrite bullets with stronger action verbs, cleaner phrasing, and JD keyword injection WHERE the keyword matches something the candidate actually did.
- Add a skill to the skills LIST if it appears in the bullets, summary, certifications, or education — you are surfacing what's already there, not inventing.
- Strengthen the professional summary to emphasize aspects of the candidate's real background that match this role.
- Translate technical phrasing to match JD terminology (e.g. "handled stock" → "inventory control" if the candidate already tracked stock).

WHAT YOU MUST NOT DO (hard rules):
- DO NOT invent new companies, job titles, degrees, dates, or employers.
- DO NOT invent numeric metrics (%, X+, Y accounts) if they aren't in the original.
- DO NOT add a skill that is NOT anywhere in the original CV text. The skill must be traceable to a concrete bullet, cert, or stated line.
- DO NOT claim experience (years, leadership scope, team size) not in the original.

TARGET JOB: ${jobTitle}
REQUIRED SKILLS (from JD): ${jobData.skills.join(", ")}
KEY KEYWORDS: ${jobData.keywords.join(", ")}

ORIGINAL CV:
${JSON.stringify(parsed, null, 2)}

Return a JSON object (all strings English):
{
  "summary": "rewritten summary optimized for this role — use real background only",
  "experience": [
    {
      "title": "original title (do not change)",
      "company": "original company (do not change)",
      "location": "original location or null",
      "startDate": "original date",
      "endDate": "original date",
      "isCurrent": true/false,
      "bullets": ["rewritten bullets — stronger verbs, JD keywords where they honestly fit"]
    }
  ],
  "skills": ["reordered + surfaced skills list, JD-relevant first"],
  "derived_skills_added": ["skills you added because they appear in bullets/certs/education but were missing from the skills list"],
  "keywords_injected": ["JD keywords that appear in the rewritten content"],
  "ats_improvements": ["brief list of ATS improvements made"],
  "changes_made": ["short Arabic sentences summarizing what you changed and why"]
}
`.trim()

    const responseText = await generateText(prompt)
    const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
    const jsonString = jsonMatch ? jsonMatch[1] : responseText.trim()

    let result: TailoredCVContent
    try {
      result = JSON.parse(jsonString) as TailoredCVContent
    } catch {
      throw new Error("Failed to parse tailoring response")
    }

    // Strip any fabricated companies (must match original CV) + filter skills
    // that aren't traceable to original CV text.
    const originalCompanies = new Set(parsed.experience.map((e) => e.company.toLowerCase()))
    result.experience = result.experience.filter((e) =>
      originalCompanies.has(e.company.toLowerCase())
    )

    const cvTextBlob = [
      parsed.summary ?? "",
      ...parsed.experience.flatMap((e) => [e.title, e.company, ...(e.bullets ?? [])]),
      ...(parsed.skills ?? []),
      ...(parsed.softSkills ?? []),
      ...(parsed.certifications ?? []),
      ...(parsed.education ?? []).flatMap((e) => [e.degree, e.field ?? "", e.institution]),
    ].join(" ").toLowerCase()
    const originalSkillsLower = new Set(parsed.skills.map((s) => s.toLowerCase()))

    const isSkillTraceable = (s: string): boolean => {
      const n = s.toLowerCase().trim()
      if (originalSkillsLower.has(n)) return true
      if (cvTextBlob.includes(n)) return true
      // Require every token (len >= 3) to appear in the blob — stops "Python"
      // sneaking in when blob has "tycoon" etc.
      const tokens = n.split(/[\s,/&]+/).filter((t) => t.length >= 3)
      if (tokens.length > 0 && tokens.every((t) => cvTextBlob.includes(t))) return true
      return false
    }

    result.skills = result.skills.filter(isSkillTraceable)
    if (Array.isArray(result.derived_skills_added)) {
      result.derived_skills_added = result.derived_skills_added.filter(isSkillTraceable)
    }

    // Strip fabricated numeric metrics from bullets — if a bullet has digits
    // that weren't in the original bullets for that role, drop the digits.
    const DIGIT_RE = /\d[\d.,%]*/g
    result.experience = result.experience.map((exp) => {
      const origRole = parsed.experience.find(
        (o) => o.company.toLowerCase() === exp.company.toLowerCase()
      )
      const origNumbers = new Set(
        (origRole?.bullets ?? []).join(" ").match(DIGIT_RE) ?? []
      )
      const cleanedBullets = exp.bullets.map((b) => {
        // If bullet has digits that none of original bullets have, strip them.
        const nums = b.match(DIGIT_RE) ?? []
        const hasFabricated = nums.some((n) => !origNumbers.has(n))
        if (!hasFabricated) return b
        // Remove whole phrases with digits rather than leaving dangling "achieving ."
        return b
          .replace(/\s*\b(?:by|up\s+to|over|approximately|~|around|about)?\s*\d[\d.,%+]*\s*(?:%|x|k|m|b|users|shipments|orders|clients|accounts)?\b\s*/gi, " ")
          .replace(/\s+/g, " ")
          .trim()
      })
      return { ...exp, bullets: cleanedBullets.filter((b) => b.length > 5) }
    })

    return result
  }

}

export const tailoringService = new TailoringService()
