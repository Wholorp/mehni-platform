/**
 * cv-normalize.ts — deterministic cleanup for parser artifacts.
 *
 * PDF-parsed CVs sometimes arrive with leaked fields:
 * - `title` contains the whole role header ("Title | Company Mon YYYY")
 * - `company` is empty OR contains a leaked bullet starting with ▪•●-
 * - `location` contains the continuation of a leaked bullet
 * - `degree` has the date range appended
 * - `institution` is duplicated into `field` with GPA tail
 *
 * This module fixes these deterministically — no AI, no fabrication.
 * Everything extracted already exists in the original strings.
 */

import type { WorkExperience, Education } from "@/types"

const BULLET_GLYPH_RE = /^[\s\u200f\u200e]*[▪●■◦○*•·–-]+\s*/
const MONTH_RE = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
const YEAR_RE = "(?:19|20)\\d{2}"
const PRESENT_RE = "(?:Present|Current|Now)"

// Match a trailing date range on a string: " Jan 2025 – Feb 2026" / " 2021 – 2025" / " Mar 2022 – Present"
const TRAILING_DATE_RANGE_RE = new RegExp(
  `\\s+((?:${MONTH_RE}\\s+)?${YEAR_RE})\\s*[–—-]\\s*((?:${MONTH_RE}\\s+)?(?:${YEAR_RE}|${PRESENT_RE}))\\s*$`,
  "i"
)

// Match a trailing single date: " Jan 2025" / " 2025"
const TRAILING_SINGLE_DATE_RE = new RegExp(
  `\\s+((?:${MONTH_RE}\\s+)?${YEAR_RE})\\s*$`,
  "i"
)

// GPA pattern: "GPA: 4.16 / 5.0" or "GPA 4.16/5"
const GPA_RE = /\s*\|?\s*GPA\s*[:：]?\s*(\d(?:\.\d+)?)\s*\/?\s*(\d(?:\.\d+)?)?\s*$/i

function normalizeSpaces(s: string): string {
  return s
    .replace(/[\u200e\u200f]/g, "") // RTL/LTR marks
    .replace(/\s+/g, " ")
    .replace(/\s*[|·]\s*/g, " | ")
    .trim()
}

/**
 * Parse a trailing date fragment from a string. Returns { cleaned, startDate, endDate, isCurrent }.
 * If no date match, returns the original string with empty date fields.
 */
function extractTrailingDates(
  s: string
): { cleaned: string; startDate?: string; endDate?: string; isCurrent?: boolean } {
  const range = s.match(TRAILING_DATE_RANGE_RE)
  if (range) {
    const start = range[1].trim()
    const end = range[2].trim()
    const isCurrent = /present|current|now/i.test(end)
    return {
      cleaned: s.slice(0, range.index).trim(),
      startDate: start,
      endDate: isCurrent ? undefined : end,
      isCurrent,
    }
  }
  const single = s.match(TRAILING_SINGLE_DATE_RE)
  if (single) {
    return {
      cleaned: s.slice(0, single.index).trim(),
      startDate: single[1].trim(),
    }
  }
  return { cleaned: s }
}

/**
 * Split "Title | Company Mon YYYY" into { title, company, startDate, endDate, isCurrent }.
 * Also handles cases where dates weren't split and leaked into title.
 */
export function normalizeExperienceHeader(exp: WorkExperience): WorkExperience {
  let title = normalizeSpaces(exp.title ?? "")
  let company = normalizeSpaces(exp.company ?? "")
  let startDate = exp.startDate
  let endDate = exp.endDate
  let isCurrent = exp.isCurrent

  // Case 1: bullet glyph or lowercase-start in company = leaked bullet.
  // Move it (with trailing location continuation) back into bullets.
  const leakedBullets: string[] = []
  if (company && (BULLET_GLYPH_RE.test(company) || /^[a-z]/.test(company))) {
    const bulletText = company.replace(BULLET_GLYPH_RE, "").trim()
    const locationTail = (exp.location ?? "").trim()
    const joined = [bulletText, locationTail].filter(Boolean).join(" ").trim()
    if (joined) leakedBullets.push(joined)
    company = ""
  }

  // Case 2: title contains pipe — split title|company[|...].
  if (title.includes("|") && !company) {
    const parts = title.split("|").map((p) => p.trim()).filter(Boolean)
    if (parts.length >= 2) {
      title = parts[0]
      company = parts.slice(1).join(" | ")
    }
  }

  // Case 3: title still has trailing date fragment → extract. Always prefer
  // inline dates from the original text over parser-guessed date fields.
  const fromTitle = extractTrailingDates(title)
  if (fromTitle.startDate) {
    title = fromTitle.cleaned
    startDate = fromTitle.startDate
    endDate = fromTitle.endDate
    isCurrent = fromTitle.isCurrent ?? isCurrent
  }

  // Case 4: company has trailing date fragment → extract.
  if (company) {
    const fromCompany = extractTrailingDates(company)
    if (fromCompany.startDate) {
      company = fromCompany.cleaned
      startDate = fromCompany.startDate
      endDate = fromCompany.endDate
      isCurrent = fromCompany.isCurrent ?? isCurrent
    }
  }

  // Case 5: startDate looks wrong (e.g. parser wrote "2026" for a past role where endDate=Present was set by heuristic)
  // — leave untouched; too risky to guess without source.

  const bullets = [...leakedBullets, ...(exp.bullets ?? [])]
    .map((b) => normalizeSpaces(b.replace(BULLET_GLYPH_RE, "")))
    .filter((b) => b.length > 3)

  return {
    ...exp,
    title: title || exp.title,
    company,
    startDate,
    endDate,
    isCurrent,
    bullets,
    // Only keep location if it wasn't absorbed into a leaked bullet.
    location: leakedBullets.length > 0 ? undefined : exp.location,
  }
}

/**
 * Split "Bachelor's Degree in X 2021 – 2025" / "Institution | GPA: 4.16 / 5.0" into clean fields.
 */
export function normalizeEducationHeader(edu: Education): Education {
  let degree = normalizeSpaces(edu.degree ?? "")
  let field = normalizeSpaces(edu.field ?? "")
  let institution = normalizeSpaces(edu.institution ?? "")
  let gpa = edu.gpa
  let startDate = edu.startDate
  let endDate = edu.endDate

  // Extract GPA from field or institution if not set
  for (const candidate of [institution, field]) {
    const m = candidate.match(GPA_RE)
    if (m && !gpa) {
      gpa = m[1]
      break
    }
  }
  institution = institution.replace(GPA_RE, "").trim()
  field = field.replace(GPA_RE, "").trim()

  // Extract trailing date range from degree — prefer inline dates over parser guesses.
  const range = degree.match(TRAILING_DATE_RANGE_RE)
  if (range) {
    startDate = range[1].trim()
    endDate = /present|current|now/i.test(range[2]) ? undefined : range[2].trim()
    degree = degree.slice(0, range.index).trim()
  }

  // If field duplicates institution (same string), clear field.
  if (field && institution && field.toLowerCase() === institution.toLowerCase()) {
    field = ""
  }

  // If institution is empty but field has it (with GPA stripped), move it.
  if (!institution && field) {
    institution = field
    field = ""
  }

  return {
    ...edu,
    degree: degree || edu.degree,
    field: field || undefined,
    institution: institution || edu.institution,
    gpa,
    startDate,
    endDate,
  }
}

/**
 * Run all normalizers on a CVDoc's flat fields.
 * Returns { experience, education, changed } — changed is true if anything meaningful was fixed.
 */
export function normalizeParserArtifacts(
  experience: WorkExperience[],
  education: Education[]
): { experience: WorkExperience[]; education: Education[]; changed: boolean } {
  let changed = false

  const newExp = experience.map((exp) => {
    const fixed = normalizeExperienceHeader(exp)
    if (
      fixed.title !== exp.title ||
      fixed.company !== exp.company ||
      fixed.startDate !== exp.startDate ||
      fixed.endDate !== exp.endDate ||
      JSON.stringify(fixed.bullets) !== JSON.stringify(exp.bullets ?? [])
    ) {
      changed = true
    }
    return fixed
  })

  const newEdu = education.map((edu) => {
    const fixed = normalizeEducationHeader(edu)
    if (
      fixed.degree !== edu.degree ||
      fixed.field !== edu.field ||
      fixed.institution !== edu.institution ||
      fixed.gpa !== edu.gpa ||
      fixed.startDate !== edu.startDate ||
      fixed.endDate !== edu.endDate
    ) {
      changed = true
    }
    return fixed
  })

  return { experience: newExp, education: newEdu, changed }
}
