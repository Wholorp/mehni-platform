/**
 * cv-sections.ts — bridge between legacy `ParsedCV` flat shape and the new
 * dynamic sections model used by the Edit CV page.
 *
 * Storage: `CV.parsedContent` is a `CVDoc` = ParsedCV + { personal, sections }.
 * - `sections[]` is the source of truth for the editor + PDF render order.
 * - The flat ParsedCV fields are derived on save so existing scoring,
 *   analysis, tailoring and old templates keep working unchanged.
 */

import type {
  CVDoc,
  CVPersonal,
  CVSection,
  ParsedCV,
  SectionType,
  ProjectItem,
  AwardItem,
  VolunteerItem,
  PublicationItem,
  CertificationItem,
  WorkExperience,
  Education,
  Language,
} from "@/types"
import { DEFAULT_DESIGN, DEFAULT_TEMPLATE_ID } from "@/types"

// ─── Catalog ──────────────────────────────────────────────────────────────────

export const SECTION_CATALOG: Array<{ type: SectionType; defaultTitle: string; defaultTitleAr: string }> = [
  { type: "summary",        defaultTitle: "Professional Summary",  defaultTitleAr: "الملخص المهني" },
  { type: "experience",     defaultTitle: "Work Experience",        defaultTitleAr: "الخبرة العملية" },
  { type: "education",      defaultTitle: "Education",              defaultTitleAr: "التعليم" },
  { type: "skills",         defaultTitle: "Skills",                 defaultTitleAr: "المهارات" },
  { type: "projects",       defaultTitle: "Projects",               defaultTitleAr: "المشاريع" },
  { type: "certifications", defaultTitle: "Certifications",         defaultTitleAr: "الشهادات" },
  { type: "languages",      defaultTitle: "Languages",              defaultTitleAr: "اللغات" },
  { type: "awards",         defaultTitle: "Awards",                 defaultTitleAr: "الجوائز" },
  { type: "volunteer",      defaultTitle: "Volunteer Work",         defaultTitleAr: "العمل التطوعي" },
  { type: "interests",      defaultTitle: "Interests",              defaultTitleAr: "الاهتمامات" },
  { type: "publications",   defaultTitle: "Publications",           defaultTitleAr: "المنشورات" },
  { type: "custom",         defaultTitle: "Custom Section",         defaultTitleAr: "قسم مخصص" },
]

export function defaultTitleFor(type: SectionType): string {
  return SECTION_CATALOG.find((c) => c.type === type)?.defaultTitle ?? "Section"
}

let _idCounter = 0
function uid(): string {
  // crypto.randomUUID is fine in Node 18+ and modern browsers
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  _idCounter += 1
  return `s_${Date.now().toString(36)}_${_idCounter}`
}

export function newSection(type: SectionType, title?: string, order = 0): CVSection {
  return {
    id: uid(),
    type,
    title: title?.trim() || defaultTitleFor(type),
    order,
    visible: true,
    content: type === "summary" || type === "custom" || type === "interests" ? "" : undefined,
    items: itemBasedTypes.has(type) ? [] : undefined,
  }
}

const itemBasedTypes = new Set<SectionType>([
  "experience", "education", "skills", "projects",
  "certifications", "languages", "awards", "volunteer", "publications",
])

// ─── ParsedCV → sections ──────────────────────────────────────────────────────

export function cvToDoc(cv: ParsedCV): CVDoc {
  // If already a CVDoc with sections — return as-is (idempotent).
  const maybe = cv as CVDoc
  if (maybe.sections && maybe.sections.length > 0 && maybe.personal) {
    // Ensure design layer exists even on legacy rows.
    return {
      ...maybe,
      templateId: maybe.templateId ?? DEFAULT_TEMPLATE_ID,
      design: maybe.design ?? DEFAULT_DESIGN,
    }
  }

  const personal: CVPersonal = {
    name: cv.name ?? "",
    nameAr: cv.nameAr,
    email: cv.email,
    phone: cv.phone,
    location: cv.location,
    linkedin: cv.linkedin,
  }

  const sections: CVSection[] = []
  let order = 0
  const push = (s: CVSection) => { s.order = order++; sections.push(s) }

  if (cv.summary?.trim()) {
    push({ ...newSection("summary"), content: cv.summary })
  }
  if (cv.experience?.length) {
    push({ ...newSection("experience"), items: cv.experience })
  }
  if (cv.education?.length) {
    push({ ...newSection("education"), items: cv.education })
  }
  if ((cv.skills?.length ?? 0) + (cv.softSkills?.length ?? 0) > 0) {
    push({
      ...newSection("skills"),
      items: undefined,
      content: undefined,
      // Skills is stored grouped to support the existing template router.
      // We keep raw lists in items so the editor can edit them flat.
      // groups is computed at render time.
      // Persist as { items, soft } on the section payload.
      // (Using `unknown[]` shape via items to fit CVSection.)
      // -- structured payload attached as extra field; CVSection allows extras
      payload: { tech: cv.skills ?? [], soft: cv.softSkills ?? [] },
    } as CVSection & { payload: { tech: string[]; soft: string[] } })
  }
  if (cv.certifications?.length) {
    push({
      ...newSection("certifications"),
      items: cv.certifications.map<CertificationItem>((c) => {
        // legacy stored "Title – Provider"
        const [name, issuer] = c.split(" – ")
        return { name: name?.trim() ?? c, issuer: issuer?.trim() }
      }),
    })
  }
  if (cv.languages?.length) {
    push({ ...newSection("languages"), items: cv.languages })
  }

  return { ...cv, personal, sections }
}

// ─── sections → ParsedCV (back-compat for scoring/render) ────────────────────

interface SkillsPayload { tech: string[]; soft: string[] }

function readSkills(s: CVSection): SkillsPayload {
  const p = (s as unknown as { payload?: SkillsPayload }).payload
  if (p && Array.isArray(p.tech)) return { tech: p.tech, soft: p.soft ?? [] }
  // Editor may also store flat items
  if (Array.isArray(s.items)) return { tech: s.items as string[], soft: [] }
  return { tech: [], soft: [] }
}

export function docToParsedCV(doc: CVDoc): ParsedCV {
  const p = doc.personal ?? {
    name: doc.name ?? "", email: doc.email, phone: doc.phone,
    location: doc.location, linkedin: doc.linkedin,
  }
  const sections = (doc.sections ?? []).filter((s) => s.visible).sort((a, b) => a.order - b.order)

  const summarySec = sections.find((s) => s.type === "summary")
  const experience = (sections.find((s) => s.type === "experience")?.items ?? []) as WorkExperience[]
  const education  = (sections.find((s) => s.type === "education")?.items  ?? []) as Education[]
  const certsSec   = sections.find((s) => s.type === "certifications")
  const langs      = (sections.find((s) => s.type === "languages")?.items  ?? []) as Language[]
  const skillsSec  = sections.find((s) => s.type === "skills")
  const skillsP    = skillsSec ? readSkills(skillsSec) : { tech: [], soft: [] }

  const certifications = certsSec
    ? (certsSec.items as CertificationItem[]).map((c) =>
        c.issuer ? `${c.name} – ${c.issuer}` : c.name)
    : []

  return {
    name:     p.name ?? "",
    nameAr:   p.nameAr,
    email:    p.email,
    phone:    p.phone,
    location: p.location,
    linkedin: p.linkedin,
    summary:  summarySec?.content,
    experience,
    education,
    skills:   skillsP.tech,
    softSkills: skillsP.soft,
    certifications,
    languages: langs,
  }
}

// ─── Persisted shape: CVDoc with both flat fields + sections ─────────────────

export function buildCVDoc(
  personal: CVPersonal,
  sections: CVSection[],
  opts?: { templateId?: import("@/types").TemplateId; design?: import("@/types").DesignSettings }
): CVDoc {
  const normalized = sections.map((s, i) => ({ ...s, order: i }))
  const flat = docToParsedCV({ ...personal, personal, sections: normalized } as unknown as CVDoc)
  return {
    ...flat,
    personal,
    sections: normalized,
    templateId: opts?.templateId ?? DEFAULT_TEMPLATE_ID,
    design: opts?.design ?? DEFAULT_DESIGN,
  }
}

// ─── Type-aware item factories ───────────────────────────────────────────────

export function emptyItemFor(type: SectionType): unknown {
  switch (type) {
    case "experience":     return { title: "", company: "", startDate: "", endDate: "", isCurrent: false, bullets: [""] } satisfies WorkExperience
    case "education":      return { degree: "", field: "", institution: "", startDate: "", endDate: "", gpa: "" } satisfies Education
    case "projects":       return { name: "", role: "", startDate: "", endDate: "", url: "", description: "", bullets: [""] } satisfies ProjectItem
    case "certifications": return { name: "", issuer: "", date: "", url: "" } satisfies CertificationItem
    case "languages":      return { name: "", level: "intermediate" } satisfies Language
    case "awards":         return { title: "", issuer: "", date: "", description: "" } satisfies AwardItem
    case "volunteer":      return { role: "", organization: "", startDate: "", endDate: "", bullets: [""] } satisfies VolunteerItem
    case "publications":   return { title: "", publisher: "", date: "", url: "" } satisfies PublicationItem
    default:               return null
  }
}
