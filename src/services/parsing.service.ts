/**
 * ParsingService — hybrid CV parser
 *
 * Strategy (in order):
 *  1. Extract raw text (pdf-parse / mammoth) — no AI
 *  2. Heuristic regex parser — no AI, handles most structured CVs
 *  3. Claude fallback — ONLY if heuristic quality score is below threshold
 *
 * This reduces AI calls by ~70% for well-formatted CVs.
 */

import { PDFParse } from "pdf-parse"
import mammoth from "mammoth"
import { generateText } from "@/lib/claude"
import { cvToDoc } from "@/lib/cv-sections"
import { normalizeParserArtifacts } from "@/lib/cv-normalize"
import type { CVDoc, CVSection, ParsedCV, SectionType } from "@/types"

// ─── Section reordering helper ───────────────────────────────────────────────
// Preserves the order in which sections appeared in the source CV. Sections
// detected in source come first (in source order), unknown ones append after.
function reorderSections(sections: CVSection[], detected: SectionType[]): CVSection[] {
  const known = detected
    .map((t) => sections.find((s) => s.type === t))
    .filter((s): s is CVSection => Boolean(s))
  const rest = sections.filter((s) => !known.includes(s))
  return [...known, ...rest].map((s, i) => ({ ...s, order: i }))
}

// ─── Text extraction ─────────────────────────────────────────────────────────

export class ParsingService {
  async extractTextFromPDF(buffer: Buffer): Promise<string> {
    const parser = new PDFParse({ data: new Uint8Array(buffer) })
    const result = await parser.getText()
    return result.text.trim()
  }

  async extractTextFromDOCX(buffer: Buffer): Promise<string> {
    const result = await mammoth.extractRawText({ buffer })
    return result.value.trim()
  }

  async extractTextFromFile(buffer: Buffer, mimeType: string): Promise<string> {
    if (mimeType === "application/pdf") return this.extractTextFromPDF(buffer)
    if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      return this.extractTextFromDOCX(buffer)
    }
    throw new Error(`Unsupported file type: ${mimeType}`)
  }

  // ─── Heuristic parser ───────────────────────────────────────────────────────

  private extractEmail(text: string): string | null {
    const m = text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/)
    return m ? m[0] : null
  }

  private extractPhone(text: string): string | null {
    const m = text.match(/(?:\+966|00966|0)?[\s.-]?[5][0-9]{8}|(?:\+?\d[\s.-]?){7,14}\d/)
    return m ? m[0].trim() : null
  }

  private extractName(text: string): string | null {
    // First 5 non-empty lines — find one that looks like a name
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8)
    for (const line of lines) {
      // Skip lines with @, http, digits-only, or very short/long
      if (line.includes("@") || line.includes("http") || /^\d+$/.test(line)) continue
      if (line.length < 3 || line.length > 60) continue
      // Arabic or Latin name pattern: 2-5 words, mostly letters
      if (/^[\u0600-\u06FFa-zA-Z][\u0600-\u06FF\s.a-zA-Z'-]{2,50}$/.test(line)) {
        return line
      }
    }
    return null
  }

  /** Order in which sections appeared in the source CV (for editor preservation). */
  private detectedOrder: SectionType[] = []

  private splitSections(text: string): Record<string, string> {
    // `te\w*nical` tolerates common typos ("tecnical", "tehnical").
    // `soft\s+skills` catches a second skills-like header; merged into `skills`.
    const sectionHeaders: Record<string, RegExp> = {
      summary: /^(professional\s+summary|summary|objective|about me|profile|ملخص|نبذة|الهدف)/im,
      experience: /^(work\s+experience|experience|employment|professional\s+experience|الخبرة|خبرات\s+العمل|المسيرة\s+المهنية)/im,
      education: /^(education|academic|التعليم|المؤهلات|الدراسة)/im,
      skills: /^(skills|te\w*nical\s+skills|soft\s+skills|competencies|hard\s+skills|key\s+skills|core\s+skills|المهارات|الكفاءات)/im,
      certifications: /^(certifications?|certificates?|courses(?:\s*&|\s+and)?\s*(?:professional\s+development)?|professional\s+development|training|الشهادات|المؤهلات\s+المهنية|الدورات)/im,
      languages: /^(languages?|اللغات)/im,
    }

    const lines = text.split("\n")
    const result: Record<string, string> = {}
    const order: SectionType[] = []
    let current = "preamble"
    let buffer: string[] = []

    const flushBuffer = () => {
      if (!buffer.length) return
      const text = buffer.join("\n")
      // If the same section key already has content (e.g. TECHNICAL SKILLS
      // followed by SOFT SKILLS — both map to `skills`), concatenate instead
      // of overwriting so no user data is lost.
      result[current] = result[current] ? `${result[current]}\n${text}` : text
    }

    // A real section header is a SHORT, standalone line. Inline labels like
    // "Technical Skills Data Analysis (Excel) | ERP: ..." accidentally match
    // the `technical skills` pattern and eat following content. Guard by
    // requiring: (a) the header keyword to match at line start AND
    // (b) either the line is ≤40 chars, or it ends with `:`, or the match
    // consumes the entire line (ignoring trivial decorators).
    const isRealHeader = (trimmed: string, pattern: RegExp): boolean => {
      if (!pattern.test(trimmed)) return false
      if (trimmed.length <= 40) return true
      if (/:\s*$/.test(trimmed)) return true
      // Match that consumes line (maybe with &/and/- decorators) is OK.
      const m = trimmed.match(pattern)
      if (!m) return false
      const rest = trimmed.slice(m[0].length).trim()
      return rest.length === 0 || /^[&\-–—|:/]|^and\b|^or\b/i.test(rest) && rest.length < 30
    }

    for (const line of lines) {
      const trimmed = line.trim()
      let matched = false
      for (const [section, pattern] of Object.entries(sectionHeaders)) {
        if (isRealHeader(trimmed, pattern)) {
          flushBuffer()
          current = section
          buffer = []
          matched = true
          if (!order.includes(section as SectionType)) order.push(section as SectionType)
          break
        }
      }
      if (!matched) buffer.push(line)
    }
    flushBuffer()
    this.detectedOrder = order
    return result
  }

  private extractSkills(skillsText: string): string[] {
    if (!skillsText) return []

    // Step 1: join PDF-wrapped continuation lines. A row ending with `&`, `,`,
    // `|`, or `;` is a continuation — concatenate with the next row so
    // "Procurement &\nVendors" becomes "Procurement & Vendors".
    const joined = skillsText
      .split("\n")
      .reduce<string[]>((acc, line) => {
        const t = line.trim()
        if (!t) return acc
        const prev = acc[acc.length - 1]
        if (prev && /[&,|،;]\s*$/.test(prev)) {
          acc[acc.length - 1] = `${prev} ${t}`.replace(/\s{2,}/g, " ")
        } else {
          acc.push(t)
        }
        return acc
      }, [])
      .join("\n")

    // Step 2: split on newlines, bullet glyphs, AND sentence-ending periods.
    // Strip inline category labels ("Technical Skills X | Y" → "X | Y").
    const rows = joined
      .split(/[\n•\u2022]+|\.(?=\s|$)/)
      .map((s) => s.trim().replace(/^[•\-*·]\s*/, "").trim())
      .map((s) => s.replace(/^(?:te\w*nical|soft|hard|key|core)\s+skills\s*[:\-–—]?\s+/i, ""))
      .map((s) => s.trim())
      .filter((s) => s.length > 1)

    const expanded: string[] = []
    for (const row of rows) {
      // Pattern A: "Category (X, Y, Z)" → emit X, Y, Z
      const parenMatch = row.match(/^[^()]+\(([^()]+)\)\s*$/)
      if (parenMatch) {
        const inner = parenMatch[1]
        for (const piece of inner.split(/[,،/;|]|\s[–—-]\s/)) {
          const v = piece.trim()
          if (v.length > 1 && v.length < 60) expanded.push(v)
        }
        continue
      }
      // Pattern B: plain "A, B, C" → split on commas/separators
      if (/[,،;|]/.test(row)) {
        for (const piece of row.split(/[,،;|]/)) {
          const v = piece.trim()
          if (v.length > 1 && v.length < 60) expanded.push(v)
        }
        continue
      }
      // Plain single item
      if (row.length < 80) expanded.push(row)
    }

    const seen = new Set<string>()
    const out: string[] = []
    for (const s of expanded) {
      const key = s.toLowerCase().replace(/\s+/g, " ")
      if (seen.has(key)) continue
      seen.add(key)
      out.push(s)
      if (out.length >= 40) break
    }
    return out
  }

  /**
   * Extract experience entries from the experience-section text.
   *
   * Handles the realistic PDF-extraction shape where:
   *  - multiple roles are concatenated with single newlines (no \n\n boundary),
   *  - real bullets wrap mid-sentence across 2–3 lines,
   *  - role headers look like "Job Title 2020-03 – 2022-12" followed by
   *    "Company – City" on the next line.
   *
   * Algorithm:
   *  1. Detect inner role-header lines (contain a date-range pattern) and
   *     split the block into one segment per role.
   *  2. For each segment: first line = title+dates, second line = company,
   *     remaining lines = bullet content.
   *  3. Stitch continuation lines: a line that does NOT start with a bullet
   *     glyph or a capital letter is appended to the previous bullet.
   *  4. Strip obvious non-bullet lines (company-only, location-only).
   */
  private extractExperience(expText: string): ParsedCV["experience"] {
    if (!expText) return []

    // Accept YYYY, YYYY-MM, YYYY/MM, and M/YYYY or MM/YYYY formats on either
    // side of the separator. Saudi CVs often use `8/2025 – 12/2025`.
    const DATE_SIDE = `(?:(?:19|20)\\d{2}(?:[-/]\\d{1,2})?|\\d{1,2}\\/(?:19|20)\\d{2})`
    // Accept dash (– — -) OR the word "to" as the range separator.
    const DATE_SEP = `(?:\\s*[–—\\-]\\s*|\\s+to\\s+)`
    const DATE_RANGE_RE = new RegExp(
      `\\b${DATE_SIDE}${DATE_SEP}(?:${DATE_SIDE}|present|current|now|الحاضر|حتى\\s*الآن)\\b`,
      "i"
    )
    const MONTH_YEAR_RE = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}/i
    const ROLE_HEADER_RE = new RegExp(`(${DATE_RANGE_RE.source})|(${MONTH_YEAR_RE.source}.*${MONTH_YEAR_RE.source})`, "i")
    const BULLET_START_RE = /^[\s]*[•●▪■◦○*\-–—]|^\s*\d+[.)]/
    const CAPITAL_START_RE = /^[A-Z\u0600-\u06FF]/
    // Strip a leading role-marker glyph (• ● ▪ ■ ◦ ○ ★) before role-header
    // detection. User CVs often prefix each role with `•`.
    const LEADING_ROLE_GLYPH = /^[\s]*[•●▪■◦○★]+\s*/

    const rawLines = expText.split("\n").map((l) => l.trim()).filter(Boolean)

    // ── Pass 1: segment into role blocks on role-header lines ───────────────
    type Segment = { headerLine: string; rest: string[] }
    const segments: Segment[] = []
    let current: Segment | null = null
    for (const rawLine of rawLines) {
      // Consider both the raw line and the glyph-stripped version when
      // deciding if it's a role header.
      const stripped = rawLine.replace(LEADING_ROLE_GLYPH, "")
      const isHeader = (ROLE_HEADER_RE.test(rawLine) || ROLE_HEADER_RE.test(stripped)) && rawLine.length < 160
      if (isHeader) {
        if (current) segments.push(current)
        current = { headerLine: stripped, rest: [] }
      } else if (current) {
        current.rest.push(rawLine)
      } else {
        // Text before first role header — ignore (section preamble).
      }
    }
    if (current) segments.push(current)

    // If no role headers detected (rare), treat whole block as one role.
    if (segments.length === 0) segments.push({ headerLine: rawLines[0] ?? "", rest: rawLines.slice(1) })

    // ── Pass 2: build experience entries ────────────────────────────────────
    const DATE_CAPTURE_RE = new RegExp(
      `(${DATE_SIDE})${DATE_SEP}(${DATE_SIDE}|present|current|الحاضر|حتى\\s*الآن)`,
      "i"
    )
    const entries: ParsedCV["experience"] = []
    for (const seg of segments.slice(0, 15)) {
      const dateMatch = seg.headerLine.match(DATE_CAPTURE_RE)
      const title = seg.headerLine
        .replace(dateMatch?.[0] ?? "", "")
        .replace(/\s{2,}/g, " ")
        .trim()
        .replace(/[–—\-|,]+\s*$/, "")
        .trim()

      // Company = first non-empty line AFTER the header.
      // Skip this extraction if the first line is itself a bullet (starts
      // with •/●/▪/-/— or has a lot of verbs). Otherwise we swallow a real
      // bullet into the company slot.
      let company = ""
      let location: string | undefined
      const rest = [...seg.rest]
      if (rest.length > 0 && !BULLET_START_RE.test(rest[0])) {
        const first = rest[0]
        // Pattern: "Company – City, Country" — both parts must be non-empty.
        const parts = first.split(/\s*[–—\-]\s*/).filter((p) => p.length > 0)
        if (parts.length >= 2 && parts[0].length > 1 && parts[0].length < 60) {
          company = parts[0].trim()
          location = parts.slice(1).join(" – ").trim()
          rest.shift()
        } else if (first.length > 1 && first.length < 80 && !/\d{4}/.test(first)) {
          company = first.trim()
          rest.shift()
        }
      }

      // ── Pass 3: stitch bullets ──────────────────────────────────────────
      const bullets: string[] = []
      for (const line of rest) {
        if (!line) continue
        // Drop pure location/company continuation tails (e.g. "affiliates.")
        if (BULLET_START_RE.test(line)) {
          bullets.push(line.replace(BULLET_START_RE, "").trim())
        } else if (CAPITAL_START_RE.test(line) && line.length > 30) {
          // Looks like a new bullet sentence (starts with capital, has substance)
          bullets.push(line)
        } else if (bullets.length > 0) {
          // Continuation — append to previous bullet with a space
          bullets[bullets.length - 1] = (bullets[bullets.length - 1] + " " + line).replace(/\s{2,}/g, " ").trim()
        }
        // else: skip orphan short lines before any bullet (likely junk)
      }

      // Filter out degenerate entries + obvious PDF footers/metadata leaks.
      const FOOTER_NOISE_RE = /^(sensitivity:|classification:|confidential:|page\s+\d+|©|all\s+rights\s+reserved)/i
      const cleanedBullets = bullets
        .map((b) => b.replace(/\s+/g, " ").trim())
        .filter((b) => b.length > 15 && !FOOTER_NOISE_RE.test(b))

      if (!title && cleanedBullets.length === 0) continue

      entries.push({
        title: title || company || "Role",
        company,
        location,
        startDate: dateMatch?.[1] ?? "",
        endDate: dateMatch?.[2],
        isCurrent: /present|current|الحاضر|حتى الآن/i.test(dateMatch?.[2] ?? ""),
        bullets: cleanedBullets,
      })
    }

    return entries
  }

  private extractEducation(eduText: string): ParsedCV["education"] {
    if (!eduText) return []
    const entries: ParsedCV["education"] = []
    const chunks = eduText.split(/\n{2,}/).filter((c) => c.trim().length > 10)

    for (const chunk of chunks.slice(0, 5)) {
      const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean)
      if (lines.length < 1) continue
      const yearMatch = chunk.match(/(\d{4})/)
      entries.push({
        degree: lines[0],
        field: lines[1] ?? undefined,
        institution: lines[2] ?? lines[1] ?? "",
        location: undefined,
        startDate: undefined,
        endDate: yearMatch ? yearMatch[1] : undefined,
        gpa: chunk.match(/gpa[\s:]+([0-9.]+)/i)?.[1] ?? undefined,
      })
    }

    return entries
  }

  private extractLanguages(langText: string): ParsedCV["languages"] {
    if (!langText) return []
    const languageNames = ["english", "arabic", "french", "german", "spanish", "urdu",
      "hindi", "chinese", "العربية", "الإنجليزية", "الفرنسية"]
    const levels = ["native", "fluent", "advanced", "intermediate", "basic",
      "أصلي", "طليق", "متقدم", "متوسط", "مبتدئ"]

    const result: ParsedCV["languages"] = []
    for (const lang of languageNames) {
      const regex = new RegExp(`(${lang})[^\\n]*`, "i")
      const m = langText.match(regex)
      if (m) {
        const level = levels.find((l) => m[0].toLowerCase().includes(l)) ?? "intermediate"
        result.push({ name: lang, level: level as ParsedCV["languages"][0]["level"] })
      }
    }
    return result
  }

  private extractCertifications(certText: string): string[] {
    if (!certText) return []
    return certText
      .split(/\n|•|-/)
      .map((s) => s.trim())
      .filter((s) => s.length > 3 && s.length < 120)
      .slice(0, 20)
  }

  /** Returns 0–10 quality score — higher = heuristic is reliable */
  private qualityScore(result: ParsedCV): number {
    let q = 0
    if (result.name) q += 2
    if (result.email) q += 1
    if (result.phone) q += 1
    if (result.experience.length >= 1) q += 3
    if (result.skills.length >= 3) q += 2
    if (result.education.length >= 1) q += 1
    return q
  }

  parseWithHeuristics(rawText: string): ParsedCV {
    const sections = this.splitSections(rawText)

    return {
      name: this.extractName(rawText) ?? "",
      nameAr: undefined,
      email: this.extractEmail(rawText) ?? undefined,
      phone: this.extractPhone(rawText) ?? undefined,
      location: undefined,
      summary: sections.summary?.slice(0, 500) ?? undefined,
      summaryAr: undefined,
      experience: this.extractExperience(sections.experience ?? ""),
      education: this.extractEducation(sections.education ?? ""),
      skills: this.extractSkills(sections.skills ?? ""),
      certifications: this.extractCertifications(sections.certifications ?? ""),
      languages: this.extractLanguages(sections.languages ?? rawText),
    }
  }

  // ─── Claude fallback ────────────────────────────────────────────────────────

  async parseWithClaude(rawText: string): Promise<ParsedCV> {
    // Truncate to 4000 chars — first portion has all key fields
    const truncated = rawText.length > 4000
      ? rawText.slice(0, 4000) + "\n[...truncated]"
      : rawText

    const prompt = `
You are a CV parser. Extract ONLY information that actually exists in this CV text.
DO NOT invent, assume, or hallucinate any data.
If a field is not present in the CV, return null or an empty array.

Return a JSON object with this exact structure:
{
  "name": "Full name as written",
  "nameAr": "Arabic name if present, else null",
  "email": "email or null",
  "phone": "phone or null",
  "location": "city/country or null",
  "summary": "professional summary/objective if present, else null",
  "summaryAr": null,
  "experience": [
    {
      "title": "job title",
      "company": "company name",
      "location": "city or null",
      "startDate": "YYYY-MM or text as written",
      "endDate": "YYYY-MM or text or null",
      "isCurrent": true/false,
      "bullets": ["achievement/responsibility as written"]
    }
  ],
  "education": [
    {
      "degree": "degree type",
      "field": "field of study or null",
      "institution": "institution name",
      "location": "city or null",
      "startDate": "year or null",
      "endDate": "year or null",
      "gpa": "GPA if present else null"
    }
  ],
  "skills": ["skill1", "skill2"],
  "certifications": ["certification name as written"],
  "languages": [
    { "name": "language", "level": "native|fluent|advanced|intermediate|basic" }
  ]
}

CV TEXT:
${truncated}
`.trim()

    const responseText = await generateText(prompt)
    const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
    const jsonString = jsonMatch ? jsonMatch[1] : responseText.trim()

    try {
      return JSON.parse(jsonString) as ParsedCV
    } catch {
      throw new Error("Failed to parse CV response as JSON")
    }
  }

  // ─── Main entry point ───────────────────────────────────────────────────────

  async parse(buffer: Buffer, mimeType: string): Promise<CVDoc> {
    const rawText = await this.extractTextFromFile(buffer, mimeType)
    if (!rawText || rawText.length < 50) {
      throw new Error("Could not extract meaningful text from the CV file")
    }

    // 1. Heuristic parse first
    const heuristic = this.parseWithHeuristics(rawText)
    const quality   = this.qualityScore(heuristic)
    const detected  = [...this.detectedOrder]

    // 2. Fallback to Claude when heuristic is weak
    const cv = quality >= 5 ? heuristic : await this.parseWithClaude(rawText)

    // 3. Deterministic post-parse normalization — fixes title/company/dates
    // artifacts ("Title | Company MonYYYY" leaks, GPA-in-institution, bullet
    // glyphs leaking into company, etc.). No AI, no fabrication.
    const { experience, education } = normalizeParserArtifacts(cv.experience, cv.education)
    cv.experience = experience
    cv.education  = education

    // 4. Convert to dynamic-sections doc + reorder per detected source order
    const doc = cvToDoc(cv)
    if (detected.length && doc.sections) doc.sections = reorderSections(doc.sections, detected)
    return doc
  }
}

export const parsingService = new ParsingService()
