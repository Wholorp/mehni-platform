/**
 * Edit CV — dynamic sections editor (2026-04-14)
 *
 * Architecture:
 *  - State = { personal, sections[] }. Sections are the single source of truth
 *    for both the UI list and the rendered PDF order.
 *  - Drag-and-drop powered by @dnd-kit (production-safe, accessible).
 *  - Each section type renders its own inline editor (SectionEditor).
 *  - On save: sections array is sent to PUT /api/cv/[id]; the API derives
 *    the legacy ParsedCV flat shape so scoring/render keep working.
 */

"use client"

import { useEffect, useState, useMemo } from "react"
import { useRouter, useParams } from "next/navigation"
import { toast } from "sonner"
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, DragEndEvent,
} from "@dnd-kit/core"
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Plus, Trash2, Save, RefreshCw, ArrowLeft, GripVertical,
  Eye, EyeOff, ChevronDown, ChevronUp, FileText,
  LayoutList, Palette, MonitorPlay, X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog"
import {
  SECTION_CATALOG, cvToDoc, defaultTitleFor, emptyItemFor, newSection,
} from "@/lib/cv-sections"
import type {
  CVDoc, CVPersonal, CVSection, SectionType,
  WorkExperience, Education, Language, ProjectItem, AwardItem,
  VolunteerItem, PublicationItem, CertificationItem,
  DesignSettings, TemplateId,
} from "@/types"
import { DEFAULT_DESIGN, DEFAULT_TEMPLATE_ID } from "@/types"

const ARABIC_RE = /[\u0600-\u06FF]/

// ─── Page ────────────────────────────────────────────────────────────────────

export default function CVEditPage() {
  const router = useRouter()
  const params = useParams()
  const cvId = params.id as string

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [personal, setPersonal] = useState<CVPersonal>({ name: "" })
  const [sections, setSections] = useState<CVSection[]>([])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [addOpen, setAddOpen] = useState(false)
  // ── Presentation layer (independent of content) ──
  const [templateId, setTemplateId] = useState<TemplateId>(DEFAULT_TEMPLATE_ID)
  const [design, setDesign] = useState<DesignSettings>(DEFAULT_DESIGN)
  const [activeTab, setActiveTab] = useState<string>("content")

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // ── Load ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/cv/${cvId}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? "فشل تحميل السيرة")
        const parsed = data.data?.parsedContent
        if (!parsed) throw new Error("السيرة لا تحتوي على محتوى")
        const doc: CVDoc = cvToDoc(parsed)
        setPersonal(doc.personal ?? { name: doc.name ?? "" })
        setSections((doc.sections ?? []).map((s, i) => ({ ...s, order: i })))
        setTemplateId(doc.templateId ?? DEFAULT_TEMPLATE_ID)
        setDesign(doc.design ?? DEFAULT_DESIGN)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "فشل تحميل السيرة")
        router.push("/cv")
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [cvId, router])

  // ── Section ops ───────────────────────────────────────────────────────────
  function updateSection(id: string, patch: Partial<CVSection>) {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }
  function removeSection(id: string) {
    setSections((prev) => prev.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i })))
  }
  function toggleVisible(id: string) {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)))
  }
  function toggleExpand(id: string) {
    setExpanded((p) => ({ ...p, [id]: !p[id] }))
  }
  function addSection(type: SectionType, title?: string) {
    setSections((prev) => {
      const s = newSection(type, title, prev.length)
      // Initialize with one empty item for list-based sections so user sees a form
      if (s.items && s.items.length === 0) {
        const empty = emptyItemFor(type)
        if (empty !== null) s.items = [empty]
      }
      const next = [...prev, s]
      setExpanded((e) => ({ ...e, [s.id]: true }))
      return next
    })
    setAddOpen(false)
  }

  // ── Drag end ──────────────────────────────────────────────────────────────
  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e
    if (!over || active.id === over.id) return
    setSections((prev) => {
      const oldIdx = prev.findIndex((s) => s.id === active.id)
      const newIdx = prev.findIndex((s) => s.id === over.id)
      const moved = arrayMove(prev, oldIdx, newIdx)
      return moved.map((s, i) => ({ ...s, order: i }))
    })
  }

  // ── Validate + save ───────────────────────────────────────────────────────
  function validate(): boolean {
    if (!personal.name.trim()) { toast.error("الاسم الكامل مطلوب"); return false }
    const all: string[] = [
      personal.name, personal.location ?? "", personal.phone ?? "",
      personal.email ?? "", personal.linkedin ?? "",
    ]
    const walk = (v: unknown) => {
      if (typeof v === "string") all.push(v)
      else if (Array.isArray(v)) v.forEach(walk)
      else if (v && typeof v === "object") Object.values(v as object).forEach(walk)
    }
    sections.forEach((s) => { all.push(s.title); if (s.content) all.push(s.content); walk(s.items) })
    for (const v of all) if (ARABIC_RE.test(v)) { toast.error("جميع الحقول يجب أن تكون بالإنجليزية"); return false }
    if (personal.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personal.email.trim())) {
      toast.error("صيغة البريد الإلكتروني غير صحيحة"); return false
    }
    return true
  }

  async function handleSave() {
    if (!validate()) return
    setSaving(true)
    try {
      const res = await fetch(`/api/cv/${cvId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personal,
          sections: sections.map((s, i) => ({ ...s, order: i })),
          templateId,
          design,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "فشل الحفظ")
      toast.success("تم تحديث السيرة")
      router.push("/cv")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل الحفظ")
    } finally {
      setSaving(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-4 pb-16">
        <Skeleton className="h-10 w-48" />
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => router.push("/cv")}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileText className="w-6 h-6" /> Edit CV
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Content, section order, and visual design are edited separately.
          </p>
        </div>
      </div>

      {/* Tabs: content vs design — enforced separation */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid grid-cols-4 w-full">
          <TabsTrigger value="content">
            <FileText className="w-4 h-4" /> المحتوى
          </TabsTrigger>
          <TabsTrigger value="sections">
            <LayoutList className="w-4 h-4" /> الأقسام
          </TabsTrigger>
          <TabsTrigger value="design">
            <Palette className="w-4 h-4" /> التصميم
          </TabsTrigger>
          <TabsTrigger value="preview">
            <MonitorPlay className="w-4 h-4" /> المعاينة
          </TabsTrigger>
        </TabsList>

        {/* ── Content tab: personal + full section editors ── */}
        <TabsContent value="content" className="space-y-6">
          <Card>
            <CardContent className="pt-6 space-y-4">
              <h2 className="font-semibold text-base mb-2">المعلومات الشخصية</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="الاسم الكامل *" value={personal.name}
                  onChange={(v) => setPersonal({ ...personal, name: v })} />
                <Field label="الموقع" value={personal.location ?? ""}
                  onChange={(v) => setPersonal({ ...personal, location: v })} />
                <Field label="الجوال" value={personal.phone ?? ""}
                  onChange={(v) => setPersonal({ ...personal, phone: v })} />
                <Field label="البريد الإلكتروني" value={personal.email ?? ""} type="email"
                  onChange={(v) => setPersonal({ ...personal, email: v })} />
                <div className="sm:col-span-2">
                  <Field label="رابط LinkedIn" value={personal.linkedin ?? ""}
                    onChange={(v) => setPersonal({ ...personal, linkedin: v })} />
                </div>
              </div>
            </CardContent>
          </Card>

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {sections.map((s, i) => (
                  <SortableSection
                    key={s.id}
                    section={s}
                    index={i + 1}
                    expanded={!!expanded[s.id]}
                    onToggleExpand={() => toggleExpand(s.id)}
                    onToggleVisible={() => toggleVisible(s.id)}
                    onRemove={() => removeSection(s.id)}
                    onUpdate={(p) => updateSection(s.id, p)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <Button variant="outline" className="w-full gap-2 py-6" onClick={() => setAddOpen(true)}>
            <Plus className="w-4 h-4" /> إضافة قسم
          </Button>
        </TabsContent>

        {/* ── Sections tab: compact reorder + visibility, no forms ── */}
        <TabsContent value="sections" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            اسحب لإعادة الترتيب. بدّل الإظهار. اضغط لتحرير محتوى أي قسم.
          </p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {sections.map((s, i) => (
                  <CompactSectionRow
                    key={s.id}
                    section={s}
                    index={i + 1}
                    onToggleVisible={() => toggleVisible(s.id)}
                    onRemove={() => removeSection(s.id)}
                    onRename={(title) => updateSection(s.id, { title })}
                    onEdit={() => { setExpanded((e) => ({ ...e, [s.id]: true })); setActiveTab("content") }}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <Button variant="outline" className="w-full gap-2" onClick={() => setAddOpen(true)}>
            <Plus className="w-4 h-4" /> إضافة قسم
          </Button>
        </TabsContent>

        {/* ── Design tab: presentation-only, never touches content ── */}
        <TabsContent value="design">
          <DesignPanel
            templateId={templateId}
            design={design}
            onTemplateChange={setTemplateId}
            onDesignChange={setDesign}
          />
        </TabsContent>

        {/* ── Preview tab: platform render of current content + design ── */}
        <TabsContent value="preview">
          <PreviewPanel
            cvId={cvId}
            active={activeTab === "preview"}
            personal={personal}
            sections={sections}
            templateId={templateId}
            design={design}
          />
        </TabsContent>
      </Tabs>

      <AddSectionDialog open={addOpen} onClose={() => setAddOpen(false)} onAdd={addSection} />

      {/* Save bar */}
      <div className="flex gap-3 sticky bottom-4 bg-background/80 backdrop-blur p-2 rounded-lg border">
        <Button className="flex-1 gap-2 py-5 text-base" onClick={handleSave} disabled={saving}>
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? "جاري الحفظ…" : "حفظ التغييرات"}
        </Button>
        <Button variant="outline" onClick={() => router.push("/cv")}>إلغاء</Button>
      </div>
    </div>
  )
}

// ─── Compact section row (Sections tab) ──────────────────────────────────────

function CompactSectionRow({
  section, index, onToggleVisible, onRemove, onRename, onEdit,
}: {
  section: CVSection
  index: number
  onToggleVisible: () => void
  onRemove: () => void
  onRename: (title: string) => void
  onEdit: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: section.id })
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }
  return (
    <Card ref={setNodeRef} style={style} className={!section.visible ? "opacity-60" : ""}>
      <CardContent className="p-2 flex items-center gap-2">
        <button
          type="button"
          className="cursor-grab active:cursor-grabbing touch-none p-1 text-muted-foreground hover:text-foreground"
          aria-label="Drag to reorder"
          {...attributes} {...listeners}
        >
          <GripVertical className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono text-muted-foreground w-5">{index}.</span>
        <Input value={section.title} onChange={(e) => onRename(e.target.value)}
          className="flex-1 font-medium border-0 px-2 h-8 focus-visible:ring-1" />
        <Button variant="ghost" size="sm" onClick={onEdit} title="Edit content">Edit</Button>
        <Button variant="ghost" size="icon" onClick={onToggleVisible}>
          {section.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </Button>
        <Button variant="ghost" size="icon" onClick={onRemove}
          className="text-destructive hover:text-destructive">
          <Trash2 className="w-4 h-4" />
        </Button>
      </CardContent>
    </Card>
  )
}

// ─── Design panel ────────────────────────────────────────────────────────────
// Presentation-only controls. Mutating any field here never touches content.

function DesignPanel({
  templateId, design, onTemplateChange, onDesignChange,
}: {
  templateId: TemplateId
  design: DesignSettings
  onTemplateChange: (t: TemplateId) => void
  onDesignChange: (d: DesignSettings) => void
}) {
  const set = <K extends keyof DesignSettings>(k: K, v: DesignSettings[K]) =>
    onDesignChange({ ...design, [k]: v })
  return (
    <Card>
      <CardContent className="pt-6 space-y-6">
        <div>
          <Label className="mb-2 block">القالب</Label>
          <Select value={templateId} onValueChange={(v) => onTemplateChange(v as TemplateId)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ats-classic">ATS Classic</SelectItem>
              <SelectItem value="ats-modern">ATS Modern</SelectItem>
              <SelectItem value="ats-compact">ATS Compact</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground mt-1">
            All templates are ATS-friendly. Design only — does not change your content.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="mb-2 block">الخط</Label>
            <Select value={design.font} onValueChange={(v) => set("font", v as DesignSettings["font"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="inter">Inter (sans-serif)</SelectItem>
                <SelectItem value="source-sans">Source Sans (sans-serif)</SelectItem>
                <SelectItem value="georgia">Georgia (serif)</SelectItem>
                <SelectItem value="times">Times New Roman (serif)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="mb-2 block">التباعد</Label>
            <Select value={design.spacing} onValueChange={(v) => set("spacing", v as DesignSettings["spacing"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="compact">Compact</SelectItem>
                <SelectItem value="comfortable">Comfortable</SelectItem>
                <SelectItem value="spacious">Spacious</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="mb-2 block">تنسيق الترويسة</Label>
            <Select value={design.headerStyle} onValueChange={(v) => set("headerStyle", v as DesignSettings["headerStyle"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="centered">Centered</SelectItem>
                <SelectItem value="left">Left-aligned</SelectItem>
                <SelectItem value="two-column">Two-column</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="mb-2 block">الفواصل</Label>
            <Select value={design.dividerStyle} onValueChange={(v) => set("dividerStyle", v as DesignSettings["dividerStyle"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="line">Solid line</SelectItem>
                <SelectItem value="dot">Dotted line</SelectItem>
                <SelectItem value="none">None</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2">
            <Label className="mb-2 block">اللون المميّز (اختياري)</Label>
            <Input
              type="text"
              placeholder="#1f2937"
              value={design.accentColor ?? ""}
              onChange={(e) => set("accentColor", e.target.value || undefined)}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Hex color for section headings and divider. Leave blank for default black.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Preview panel ───────────────────────────────────────────────────────────
// Iframe renders the platform template with live (unsaved) content + design.
// Debounced POST → /api/cv/[id]/preview returns HTML. Single source of truth
// is the server's buildATSHtml, so preview matches export byte-for-byte.

function PreviewPanel({
  cvId, active, personal, sections, templateId, design,
}: {
  cvId: string
  active: boolean
  personal: CVPersonal
  sections: CVSection[]
  templateId: TemplateId
  design: DesignSettings
}) {
  const [html, setHtml] = useState<string>("")
  const [refreshing, setRefreshing] = useState(false)

  // Debounced live refresh whenever editor state changes while tab is active.
  useEffect(() => {
    if (!active) return
    const t = setTimeout(async () => {
      setRefreshing(true)
      try {
        const res = await fetch(`/api/cv/${cvId}/preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ personal, sections, templateId, design }),
        })
        if (res.ok) setHtml(await res.text())
      } finally {
        setRefreshing(false)
      }
    }, 400)
    return () => clearTimeout(t)
  }, [active, cvId, personal, sections, templateId, design])

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex items-center justify-between p-2 border-b">
          <span className="text-sm text-muted-foreground">
            Live preview — reflects your current edits.
          </span>
          {refreshing && <RefreshCw className="w-4 h-4 animate-spin text-muted-foreground" />}
        </div>
        <iframe
          title="CV preview"
          srcDoc={html}
          className="w-full h-[85vh] bg-white"
        />
      </CardContent>
    </Card>
  )
}

// ─── Sortable section card ───────────────────────────────────────────────────

function SortableSection({
  section, index, expanded, onToggleExpand, onToggleVisible, onRemove, onUpdate,
}: {
  section: CVSection
  index: number
  expanded: boolean
  onToggleExpand: () => void
  onToggleVisible: () => void
  onRemove: () => void
  onUpdate: (p: Partial<CVSection>) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: section.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  return (
    <Card ref={setNodeRef} style={style}
      className={`${!section.visible ? "opacity-60" : ""} ${isDragging ? "shadow-lg" : ""}`}>
      <CardContent className="p-0">
        {/* Section header bar */}
        <div className="flex items-center gap-2 p-3 border-b">
          <button
            type="button"
            className="cursor-grab active:cursor-grabbing touch-none p-1 text-muted-foreground hover:text-foreground"
            aria-label="Drag to reorder"
            {...attributes} {...listeners}
          >
            <GripVertical className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono text-muted-foreground w-5">{index}.</span>
          <Input
            value={section.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            className="font-semibold border-0 px-2 h-9 focus-visible:ring-1"
          />
          <Button variant="ghost" size="icon" onClick={onToggleVisible}
            title={section.visible ? "Hide section" : "Show section"}>
            {section.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={onToggleExpand}
            title={expanded ? "Collapse" : "Expand"}>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={onRemove}
            className="text-destructive hover:text-destructive" title="Delete section">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>

        {/* Inline editor */}
        {expanded && (
          <div className="p-4">
            <SectionEditor section={section} onUpdate={onUpdate} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Section editor router ───────────────────────────────────────────────────

function SectionEditor({
  section, onUpdate,
}: { section: CVSection; onUpdate: (p: Partial<CVSection>) => void }) {
  switch (section.type) {
    case "summary":
    case "interests":
      return <TextEditor section={section} onUpdate={onUpdate} placeholder="اكتب فقرة قصيرة…" />
    case "skills":         return <SkillsEditor section={section} onUpdate={onUpdate} />
    case "languages":      return <ListEditor<Language> section={section} onUpdate={onUpdate} renderItem={LanguageRow} addLabel="Add Language" />
    case "experience":     return <ListEditor<WorkExperience> section={section} onUpdate={onUpdate} renderItem={ExperienceRow} addLabel="Add Experience" />
    case "education":      return <ListEditor<Education> section={section} onUpdate={onUpdate} renderItem={EducationRow} addLabel="Add Education" />
    case "projects":       return <ListEditor<ProjectItem> section={section} onUpdate={onUpdate} renderItem={ProjectRow} addLabel="Add Project" />
    case "awards":         return <ListEditor<AwardItem> section={section} onUpdate={onUpdate} renderItem={AwardRow} addLabel="Add Award" />
    case "volunteer":      return <ListEditor<VolunteerItem> section={section} onUpdate={onUpdate} renderItem={VolunteerRow} addLabel="Add Entry" />
    case "publications":   return <ListEditor<PublicationItem> section={section} onUpdate={onUpdate} renderItem={PublicationRow} addLabel="Add Publication" />
    case "certifications": return <ListEditor<CertificationItem> section={section} onUpdate={onUpdate} renderItem={CertificationRow} addLabel="Add Certification" />
    case "custom":         return <CustomEditor section={section} onUpdate={onUpdate} />
  }
}

// ─── Generic editors ─────────────────────────────────────────────────────────

function TextEditor({
  section, onUpdate, placeholder,
}: { section: CVSection; onUpdate: (p: Partial<CVSection>) => void; placeholder?: string }) {
  return (
    <Textarea rows={4} value={section.content ?? ""}
      onChange={(e) => onUpdate({ content: e.target.value })} placeholder={placeholder} />
  )
}

function ListEditor<T>({
  section, onUpdate, renderItem, addLabel,
}: {
  section: CVSection
  onUpdate: (p: Partial<CVSection>) => void
  renderItem: (item: T, update: (p: Partial<T>) => void, remove: () => void, idx: number) => React.ReactNode
  addLabel: string
}) {
  const items = (section.items ?? []) as T[]
  const update = (idx: number, p: Partial<T>) =>
    onUpdate({ items: items.map((it, i) => (i === idx ? { ...it, ...p } : it)) })
  const remove = (idx: number) =>
    onUpdate({ items: items.filter((_, i) => i !== idx) })
  const add = () => onUpdate({ items: [...items, emptyItemFor(section.type) as T] })

  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i} className="border rounded-lg p-3 space-y-2 relative">
          {renderItem(it, (p) => update(i, p), () => remove(i), i)}
        </div>
      ))}
      <Button variant="outline" size="sm" className="gap-1.5" onClick={add}>
        <Plus className="w-3.5 h-3.5" /> {addLabel}
      </Button>
    </div>
  )
}

function CustomEditor({
  section, onUpdate,
}: { section: CVSection; onUpdate: (p: Partial<CVSection>) => void }) {
  const isList = Array.isArray(section.items) && section.items.length > 0
  const [mode, setMode] = useState<"text" | "list">(isList ? "list" : "text")
  const items = (section.items ?? []) as string[]

  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-xs">
        <button onClick={() => { setMode("text"); onUpdate({ items: undefined }) }}
          className={`px-2 py-1 rounded border ${mode === "text" ? "bg-primary text-primary-foreground" : ""}`}>
          Paragraph
        </button>
        <button onClick={() => { setMode("list"); onUpdate({ content: undefined, items: items.length ? items : [""] }) }}
          className={`px-2 py-1 rounded border ${mode === "list" ? "bg-primary text-primary-foreground" : ""}`}>
          Bullet list
        </button>
      </div>
      {mode === "text" ? (
        <Textarea rows={4} value={section.content ?? ""}
          onChange={(e) => onUpdate({ content: e.target.value })} />
      ) : (
        <div className="space-y-2">
          {items.map((b, i) => (
            <div key={i} className="flex gap-2">
              <Input value={b} onChange={(e) =>
                onUpdate({ items: items.map((x, j) => (j === i ? e.target.value : x)) })} />
              <Button size="icon" variant="ghost" className="text-destructive shrink-0"
                onClick={() => onUpdate({ items: items.filter((_, j) => j !== i) })}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="gap-1.5"
            onClick={() => onUpdate({ items: [...items, ""] })}>
            <Plus className="w-3 h-3" /> إضافة عنصر
          </Button>
        </div>
      )}
    </div>
  )
}

// ─── Skills (special: tech + soft) ───────────────────────────────────────────

function SkillsEditor({
  section, onUpdate,
}: { section: CVSection; onUpdate: (p: Partial<CVSection>) => void }) {
  const payload = (section as unknown as { payload?: { tech: string[]; soft: string[] } }).payload
    ?? { tech: (section.items as string[] | undefined) ?? [], soft: [] }
  const setPayload = (p: { tech: string[]; soft: string[] }) =>
    onUpdate({ items: p.tech, ...({ payload: p } as object) })

  return (
    <div className="space-y-4">
      <ChipInput
        label="المهارات التقنية"
        value={payload.tech}
        onChange={(tech) => setPayload({ ...payload, tech })}
        placeholder="اكتب المهارة ثم اضغط Enter"
      />
      <ChipInput
        label="المهارات الشخصية"
        value={payload.soft}
        onChange={(soft) => setPayload({ ...payload, soft })}
        placeholder="Leadership, Communication…"
      />
    </div>
  )
}

/**
 * Chip/tag input for string lists. User types → Enter or comma to commit as chip.
 * Backspace on empty input removes the last chip. Duplicates silently ignored.
 */
function ChipInput({
  label, value, onChange, placeholder,
}: {
  label: string
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
}) {
  const [draft, setDraft] = useState("")

  const commit = (raw: string) => {
    const parts = raw.split(/[,،]/).map((p) => p.trim()).filter(Boolean)
    if (parts.length === 0) return
    const existing = new Set(value.map((v) => v.toLowerCase()))
    const additions = parts.filter((p) => !existing.has(p.toLowerCase()))
    if (additions.length) onChange([...value, ...additions])
    setDraft("")
  }

  const removeAt = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault()
      commit(draft)
    } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
      e.preventDefault()
      removeAt(value.length - 1)
    }
  }

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="min-h-11 rounded-md border border-input bg-background px-2 py-1.5 flex flex-wrap items-center gap-1.5 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1">
        {value.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary text-sm font-medium px-2 py-1 border border-primary/20"
          >
            {item}
            <button
              type="button"
              onClick={() => removeAt(i)}
              className="rounded-full hover:bg-primary/20 w-4 h-4 flex items-center justify-center cursor-pointer"
              aria-label={`Remove ${item}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKey}
          onBlur={() => draft && commit(draft)}
          placeholder={value.length === 0 ? placeholder : ""}
          className="flex-1 min-w-[8rem] bg-transparent outline-none text-sm px-1"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        اكتب المهارة واضغط Enter أو فاصلة للإضافة — Backspace يحذف الأخيرة
      </p>
    </div>
  )
}

// ─── Item rows ───────────────────────────────────────────────────────────────

function RowDelete({ onClick }: { onClick: () => void }) {
  return (
    <Button size="icon" variant="ghost"
      className="absolute top-1 left-1 w-7 h-7 text-destructive" onClick={onClick}>
      <Trash2 className="w-3.5 h-3.5" />
    </Button>
  )
}

function ExperienceRow(it: WorkExperience, update: (p: Partial<WorkExperience>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="المسمى الوظيفي *" value={it.title} onChange={(v) => update({ title: v })} />
      <Field label="جهة العمل *" value={it.company} onChange={(v) => update({ company: v })} />
      <Field label="الموقع" value={it.location ?? ""} onChange={(v) => update({ location: v })} />
      <div />
      <Field label="تاريخ البداية" value={it.startDate ?? ""} onChange={(v) => update({ startDate: v })} placeholder="Jan 2023" />
      <div className="flex flex-col gap-1">
        <Label>تاريخ النهاية</Label>
        <div className="flex items-center gap-2">
          <Input value={it.endDate ?? ""} disabled={it.isCurrent}
            onChange={(e) => update({ endDate: e.target.value })} placeholder="Dec 2024" />
          <label className="flex items-center gap-1 text-xs whitespace-nowrap">
            <input type="checkbox" checked={!!it.isCurrent}
              onChange={(e) => update({ isCurrent: e.target.checked })} /> حتى الآن
          </label>
        </div>
      </div>
    </div>
    <BulletsEditor bullets={it.bullets} onChange={(b) => update({ bullets: b })} />
  </>
}

function EducationRow(it: Education, update: (p: Partial<Education>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="الدرجة العلمية *" value={it.degree} onChange={(v) => update({ degree: v })} />
      <Field label="التخصص" value={it.field ?? ""} onChange={(v) => update({ field: v })} />
      <Field label="الجامعة *" value={it.institution} onChange={(v) => update({ institution: v })} />
      <Field label="الموقع" value={it.location ?? ""} onChange={(v) => update({ location: v })} />
      <Field label="سنة البداية" value={it.startDate ?? ""} onChange={(v) => update({ startDate: v })} />
      <Field label="سنة التخرج" value={it.endDate ?? ""} onChange={(v) => update({ endDate: v })} />
      <Field label="المعدل" value={it.gpa ?? ""} onChange={(v) => update({ gpa: v })} />
    </div>
  </>
}

function ProjectRow(it: ProjectItem, update: (p: Partial<ProjectItem>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="اسم المشروع *" value={it.name} onChange={(v) => update({ name: v })} />
      <Field label="الدور" value={it.role ?? ""} onChange={(v) => update({ role: v })} />
      <Field label="البداية" value={it.startDate ?? ""} onChange={(v) => update({ startDate: v })} />
      <Field label="النهاية" value={it.endDate ?? ""} onChange={(v) => update({ endDate: v })} />
      <div className="sm:col-span-2"><Field label="الرابط" value={it.url ?? ""} onChange={(v) => update({ url: v })} /></div>
    </div>
    <Textarea rows={2} placeholder="وصف قصير"
      value={it.description ?? ""} onChange={(e) => update({ description: e.target.value })} />
    <BulletsEditor bullets={it.bullets ?? []} onChange={(b) => update({ bullets: b })} />
  </>
}

function AwardRow(it: AwardItem, update: (p: Partial<AwardItem>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="العنوان *" value={it.title} onChange={(v) => update({ title: v })} />
      <Field label="الجهة المانحة" value={it.issuer ?? ""} onChange={(v) => update({ issuer: v })} />
      <Field label="التاريخ" value={it.date ?? ""} onChange={(v) => update({ date: v })} />
    </div>
    <Textarea rows={2} placeholder="وصف قصير"
      value={it.description ?? ""} onChange={(e) => update({ description: e.target.value })} />
  </>
}

function VolunteerRow(it: VolunteerItem, update: (p: Partial<VolunteerItem>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="الدور *" value={it.role} onChange={(v) => update({ role: v })} />
      <Field label="الجهة *" value={it.organization} onChange={(v) => update({ organization: v })} />
      <Field label="البداية" value={it.startDate ?? ""} onChange={(v) => update({ startDate: v })} />
      <Field label="النهاية" value={it.endDate ?? ""} onChange={(v) => update({ endDate: v })} />
    </div>
    <BulletsEditor bullets={it.bullets ?? []} onChange={(b) => update({ bullets: b })} />
  </>
}

function PublicationRow(it: PublicationItem, update: (p: Partial<PublicationItem>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="العنوان *" value={it.title} onChange={(v) => update({ title: v })} />
      <Field label="الناشر" value={it.publisher ?? ""} onChange={(v) => update({ publisher: v })} />
      <Field label="التاريخ" value={it.date ?? ""} onChange={(v) => update({ date: v })} />
      <Field label="الرابط" value={it.url ?? ""} onChange={(v) => update({ url: v })} />
    </div>
  </>
}

function CertificationRow(it: CertificationItem, update: (p: Partial<CertificationItem>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <Field label="اسم الشهادة *" value={it.name} onChange={(v) => update({ name: v })} />
      <Field label="الجهة المانحة" value={it.issuer ?? ""} onChange={(v) => update({ issuer: v })} />
      <Field label="التاريخ" value={it.date ?? ""} onChange={(v) => update({ date: v })} />
      <Field label="الرابط" value={it.url ?? ""} onChange={(v) => update({ url: v })} />
    </div>
  </>
}

const LANG_LEVELS: Language["level"][] = ["native", "fluent", "advanced", "intermediate", "basic"]
const LANG_LEVEL_LABELS: Record<Language["level"], string> = {
  native: "لغة أم",
  fluent: "طلاقة",
  advanced: "متقدم",
  intermediate: "متوسط",
  basic: "مبتدئ",
}
function LanguageRow(it: Language, update: (p: Partial<Language>) => void, remove: () => void) {
  return <>
    <RowDelete onClick={remove} />
    <div className="grid grid-cols-2 gap-2">
      <Field label="اللغة *" value={it.name} onChange={(v) => update({ name: v })} />
      <div className="space-y-1">
        <Label>المستوى</Label>
        <select className="border rounded-md px-3 py-2 text-sm bg-background w-full"
          value={it.level} onChange={(e) => update({ level: e.target.value as Language["level"] })}>
          {LANG_LEVELS.map((l) => <option key={l} value={l}>{LANG_LEVEL_LABELS[l]}</option>)}
        </select>
      </div>
    </div>
  </>
}

// ─── Bullets sub-editor ──────────────────────────────────────────────────────

function BulletsEditor({
  bullets, onChange,
}: { bullets: string[]; onChange: (b: string[]) => void }) {
  return (
    <div className="space-y-2">
      <Label>المهام والإنجازات</Label>
      {bullets.map((b, i) => (
        <div key={i} className="flex gap-2">
          <Input value={b} onChange={(e) => onChange(bullets.map((x, j) => (j === i ? e.target.value : x)))}
            placeholder="اكتب مهمة أو إنجازاً..." />
          {bullets.length > 1 && (
            <Button size="icon" variant="ghost" className="text-destructive shrink-0"
              onClick={() => onChange(bullets.filter((_, j) => j !== i))}>
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      ))}
      <Button variant="outline" size="sm" className="gap-1.5"
        onClick={() => onChange([...bullets, ""])}>
        <Plus className="w-3 h-3" /> Add bullet
      </Button>
    </div>
  )
}

// ─── Field helper ────────────────────────────────────────────────────────────

function Field({
  label, value, onChange, placeholder, type = "text",
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input value={value} type={type} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  )
}

// ─── Add Section dialog ──────────────────────────────────────────────────────

function AddSectionDialog({
  open, onClose, onAdd,
}: { open: boolean; onClose: () => void; onAdd: (t: SectionType, title?: string) => void }) {
  const [customTitle, setCustomTitle] = useState("")
  const types = useMemo(
    () => SECTION_CATALOG.filter((c) => c.type !== "custom"),
    []
  )

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>إضافة قسم</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {types.map((c) => (
            <Button key={c.type} variant="outline" className="justify-start"
              onClick={() => onAdd(c.type)}>
              {c.defaultTitle}
            </Button>
          ))}
        </div>
        <div className="border-t pt-3 space-y-2">
          <Label>قسم مخصّص</Label>
          <div className="flex gap-2">
            <Input placeholder="عنوان القسم (مثلاً: الهوايات)"
              value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} />
            <Button onClick={() => { onAdd("custom", customTitle || defaultTitleFor("custom")); setCustomTitle("") }}>
              Add
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
