"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Plus, Trash2, Download, RefreshCw, CheckCircle2,
  User, GraduationCap, Briefcase, Award, Wrench, Globe, FileText,
} from "lucide-react"

// ─── Types ────────────────────────────────────────────────────────────────────

interface EduEntry {
  startYear: string; endYear: string; degree: string
  major: string; university: string; gpa: string
}
interface ExpEntry {
  startDate: string; endDate: string; isCurrent: boolean
  title: string; company: string; bullets: string[]
}
interface CourseEntry { title: string; provider: string }
interface LangEntry   { language: string; level: string }

const LANG_LEVELS: Array<{ value: string; label: string }> = [
  { value: "Native",        label: "لغة أم" },
  { value: "Fluent",        label: "طلاقة" },
  { value: "Advanced",      label: "متقدم" },
  { value: "Intermediate",  label: "متوسط" },
  { value: "Basic",         label: "مبتدئ" },
]

const ARABIC_RE = /[\u0600-\u06FF]/
const hasArabic = (s: string) => ARABIC_RE.test(s)

function newEdu():    EduEntry    { return { startYear: "", endYear: "", degree: "", major: "", university: "", gpa: "" } }
function newExp():    ExpEntry    { return { startDate: "", endDate: "", isCurrent: false, title: "", company: "", bullets: [""] } }
function newCourse(): CourseEntry { return { title: "", provider: "" } }
function newLang():   LangEntry   { return { language: "", level: "Intermediate" } }

// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({ icon: Icon, title }: { icon: React.ElementType; title: string }) {
  return (
    <div className="flex items-center gap-2 mb-4 pb-2 border-b">
      <Icon className="w-4 h-4 text-primary" />
      <h2 className="font-semibold text-base">{title}</h2>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CVCreatePage() {
  const router = useRouter()

  // Personal
  const [fullName,  setFullName]  = useState("")
  const [location,  setLocation]  = useState("")
  const [phone,     setPhone]     = useState("")
  const [email,     setEmail]     = useState("")
  const [linkedin,  setLinkedin]  = useState("")

  // Summary
  const [summary, setSummary] = useState("")

  // Repeatable sections
  const [education,   setEducation]   = useState<EduEntry[]>([newEdu()])
  const [experience,  setExperience]  = useState<ExpEntry[]>([newExp()])
  const [courses,     setCourses]     = useState<CourseEntry[]>([newCourse()])
  const [languages,   setLanguages]   = useState<LangEntry[]>([newLang()])

  // Skills
  const [techSkills, setTechSkills] = useState("")
  const [softSkills, setSoftSkills] = useState("")

  // State
  const [building,    setBuilding]    = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [cvId,        setCvId]        = useState<string | null>(null)

  // ── Validation ──────────────────────────────────────────────────────────────

  function validateFields(): boolean {
    if (!fullName.trim()) {
      toast.error("الاسم الكامل مطلوب")
      return false
    }

    // Check all text fields for Arabic
    const allText = [
      fullName, location, phone, email, linkedin, summary, techSkills, softSkills,
      ...education.flatMap((e) => [e.degree, e.major, e.university, e.gpa]),
      ...experience.flatMap((e) => [e.title, e.company, ...e.bullets]),
      ...courses.flatMap((c) => [c.title, c.provider]),
      ...languages.map((l) => l.language),
    ]

    for (const val of allText) {
      if (hasArabic(val)) {
        toast.error("جميع الحقول يجب أن تكون بالإنجليزية — الأحرف العربية غير مسموحة")
        return false
      }
    }

    // Email format
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("صيغة البريد الإلكتروني غير صحيحة")
      return false
    }

    return true
  }

  // ── Submit ──────────────────────────────────────────────────────────────────

  async function handleBuild() {
    if (!validateFields()) return

    setBuilding(true)
    try {
      const res = await fetch("/api/cv/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName, location, phone, email, linkedin, summary,
          education, experience, courses,
          technicalSkills: techSkills,
          softSkills,
          languages,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "فشل إنشاء السيرة")

      setCvId(data.cvId)
      toast.success("تم إنشاء السيرة بنجاح")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل إنشاء السيرة")
    } finally {
      setBuilding(false)
    }
  }

  // ── Download ────────────────────────────────────────────────────────────────

  async function handleDownload() {
    if (!cvId) return
    setDownloading(true)
    try {
      const role = encodeURIComponent(fullName)
      const res = await fetch(`/api/cv/${cvId}/export?role=${role}`)
      if (!res.ok) throw new Error("فشل إنشاء ملف PDF")
      const blob = await res.blob()
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement("a")
      a.href     = url
      a.download = res.headers.get("content-disposition")?.match(/filename="(.+?)"/)?.[1] ?? "CV.pdf"
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل التنزيل")
    } finally {
      setDownloading(false)
    }
  }

  // ── Helpers: array mutations ────────────────────────────────────────────────

  function updateEdu(i: number, patch: Partial<EduEntry>) {
    setEducation((prev) => prev.map((e, idx) => idx === i ? { ...e, ...patch } : e))
  }
  function updateExp(i: number, patch: Partial<ExpEntry>) {
    setExperience((prev) => prev.map((e, idx) => idx === i ? { ...e, ...patch } : e))
  }
  function updateExpBullet(ei: number, bi: number, val: string) {
    setExperience((prev) => prev.map((e, idx) =>
      idx === ei ? { ...e, bullets: e.bullets.map((b, j) => j === bi ? val : b) } : e
    ))
  }
  function addBullet(ei: number) {
    setExperience((prev) => prev.map((e, idx) =>
      idx === ei ? { ...e, bullets: [...e.bullets, ""] } : e
    ))
  }
  function removeBullet(ei: number, bi: number) {
    setExperience((prev) => prev.map((e, idx) =>
      idx === ei ? { ...e, bullets: e.bullets.filter((_, j) => j !== bi) } : e
    ))
  }
  function updateCourse(i: number, patch: Partial<CourseEntry>) {
    setCourses((prev) => prev.map((c, idx) => idx === i ? { ...c, ...patch } : c))
  }
  function updateLang(i: number, patch: Partial<LangEntry>) {
    setLanguages((prev) => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l))
  }

  // ── Success screen ──────────────────────────────────────────────────────────

  if (cvId) {
    return (
      <div className="max-w-lg mx-auto mt-16 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8 text-green-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">السيرة جاهزة</h1>
          <p className="text-muted-foreground mt-1">تم إنشاء سيرتك الذاتية المتوافقة مع أنظمة ATS.</p>
        </div>
        <div className="flex flex-col gap-3">
          <Button
            size="lg"
            className="gap-2 w-full"
            onClick={handleDownload}
            disabled={downloading}
          >
            {downloading
              ? <RefreshCw className="w-4 h-4 animate-spin" />
              : <Download className="w-4 h-4" />
            }
            {downloading ? "جاري إنشاء PDF..." : "تنزيل السيرة PDF"}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            onClick={() => router.push("/cv")}
          >
            عرض في سيري الذاتية
          </Button>
        </div>
      </div>
    )
  }

  // ── Form ────────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">

      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FileText className="w-6 h-6" />
          أنشئ سيرتك الذاتية
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">جميع الحقول يجب أن تُكتب بالإنجليزية لأن السيرة تُصدَّر بصيغة ATS.</p>
      </div>

      {/* ── 1. Personal Information ───────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base"><SectionHeader icon={User} title="المعلومات الشخصية" /></CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>الاسم الكامل <span className="text-destructive">*</span></Label>
              <Input
                placeholder="Abdullah Al-Ahmed"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>الموقع</Label>
              <Input
                placeholder="Riyadh, Saudi Arabia"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>الجوال</Label>
              <Input
                placeholder="+966 5X XXX XXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>البريد الإلكتروني</Label>
              <Input
                type="email"
                placeholder="name@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>رابط LinkedIn</Label>
              <Input
                placeholder="linkedin.com/in/your-profile"
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── 2. Professional Summary ───────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <SectionHeader icon={FileText} title="الملخص المهني" />
          <Textarea
            placeholder="Write a brief summary of your professional background, skills, and career goals..."
            rows={4}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </CardContent>
      </Card>

      {/* ── 3. Education ──────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <SectionHeader icon={GraduationCap} title="التعليم" />
          {education.map((edu, i) => (
            <div key={i} className="space-y-3 p-4 border rounded-lg relative">
              {education.length > 1 && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="absolute top-2 right-2 w-7 h-7 text-destructive"
                  onClick={() => setEducation((p) => p.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>سنة البداية</Label>
                  <Input placeholder="2019" value={edu.startYear}
                    onChange={(e) => updateEdu(i, { startYear: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>سنة التخرج</Label>
                  <Input placeholder="2023" value={edu.endYear}
                    onChange={(e) => updateEdu(i, { endYear: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>الدرجة العلمية <span className="text-destructive">*</span></Label>
                  <Input placeholder="Bachelor of Science" value={edu.degree}
                    onChange={(e) => updateEdu(i, { degree: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>التخصص</Label>
                  <Input placeholder="Supply Chain Management" value={edu.major}
                    onChange={(e) => updateEdu(i, { major: e.target.value })} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>الجامعة <span className="text-destructive">*</span></Label>
                  <Input placeholder="King Abdulaziz University" value={edu.university}
                    onChange={(e) => updateEdu(i, { university: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>المعدل (اختياري)</Label>
                  <Input placeholder="4.5 / 5.0" value={edu.gpa}
                    onChange={(e) => updateEdu(i, { gpa: e.target.value })} />
                </div>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" className="gap-2"
            onClick={() => setEducation((p) => [...p, newEdu()])}>
            <Plus className="w-3.5 h-3.5" /> إضافة شهادة أخرى
          </Button>
        </CardContent>
      </Card>

      {/* ── 4. Work Experience ────────────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <SectionHeader icon={Briefcase} title="الخبرة العملية" />
          {experience.map((exp, i) => (
            <div key={i} className="space-y-3 p-4 border rounded-lg relative">
              {experience.length > 1 && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="absolute top-2 right-2 w-7 h-7 text-destructive"
                  onClick={() => setExperience((p) => p.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>المسمى الوظيفي <span className="text-destructive">*</span></Label>
                  <Input placeholder="Operations Coordinator" value={exp.title}
                    onChange={(e) => updateExp(i, { title: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>جهة العمل <span className="text-destructive">*</span></Label>
                  <Input placeholder="Saudi Aramco" value={exp.company}
                    onChange={(e) => updateExp(i, { company: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>تاريخ البداية</Label>
                  <Input placeholder="Jan 2023" value={exp.startDate}
                    onChange={(e) => updateExp(i, { startDate: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>تاريخ النهاية</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Dec 2024"
                      value={exp.endDate}
                      disabled={exp.isCurrent}
                      onChange={(e) => updateExp(i, { endDate: e.target.value })}
                    />
                    <label className="flex items-center gap-1 text-sm whitespace-nowrap cursor-pointer">
                      <input
                        type="checkbox"
                        checked={exp.isCurrent}
                        onChange={(e) => updateExp(i, { isCurrent: e.target.checked })}
                      />
                      حتى الآن
                    </label>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label>المهام والإنجازات</Label>
                {exp.bullets.map((bullet, bi) => (
                  <div key={bi} className="flex gap-2">
                    <Input
                      placeholder="Describe a key responsibility or achievement..."
                      value={bullet}
                      onChange={(e) => updateExpBullet(i, bi, e.target.value)}
                    />
                    {exp.bullets.length > 1 && (
                      <Button size="icon" variant="ghost" className="shrink-0 text-destructive"
                        onClick={() => removeBullet(i, bi)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="outline" size="sm" className="gap-1.5"
                  onClick={() => addBullet(i)}>
                  <Plus className="w-3 h-3" /> إضافة مهمة
                </Button>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" className="gap-2"
            onClick={() => setExperience((p) => [...p, newExp()])}>
            <Plus className="w-3.5 h-3.5" /> إضافة وظيفة أخرى
          </Button>
        </CardContent>
      </Card>

      {/* ── 5. Courses & Certifications ───────────────────────────────────── */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <SectionHeader icon={Award} title="الدورات والشهادات" />
          {courses.map((c, i) => (
            <div key={i} className="flex gap-3 items-start">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                <Input placeholder="Course / Certification Title (English)" value={c.title}
                  onChange={(e) => updateCourse(i, { title: e.target.value })} />
                <Input placeholder="Provider / Institution (English)" value={c.provider}
                  onChange={(e) => updateCourse(i, { provider: e.target.value })} />
              </div>
              {courses.length > 1 && (
                <Button size="icon" variant="ghost" className="text-destructive shrink-0"
                  onClick={() => setCourses((p) => p.filter((_, idx) => idx !== i))}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          ))}
          <Button variant="outline" size="sm" className="gap-2"
            onClick={() => setCourses((p) => [...p, newCourse()])}>
            <Plus className="w-3.5 h-3.5" /> إضافة دورة
          </Button>
        </CardContent>
      </Card>

      {/* ── 6. Skills ─────────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <SectionHeader icon={Wrench} title="المهارات" />
          <div className="space-y-1">
            <Label>المهارات التقنية</Label>
            <Input
              placeholder="Excel, SAP, Oracle ERP, Python, SQL, Jira"
              value={techSkills}
              onChange={(e) => setTechSkills(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">افصل بين المهارات بفاصلة</p>
          </div>
          <div className="space-y-1">
            <Label>المهارات الشخصية</Label>
            <Input
              placeholder="Leadership, Communication, Problem-Solving, Teamwork"
              value={softSkills}
              onChange={(e) => setSoftSkills(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">افصل بين المهارات بفاصلة</p>
          </div>
        </CardContent>
      </Card>

      {/* ── 7. Languages ──────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <SectionHeader icon={Globe} title="اللغات" />
          {languages.map((l, i) => (
            <div key={i} className="flex gap-3 items-center">
              <Input
                placeholder="English"
                value={l.language}
                onChange={(e) => updateLang(i, { language: e.target.value })}
                className="flex-1"
              />
              <select
                className="border rounded-md px-3 py-2 text-sm bg-background"
                value={l.level}
                onChange={(e) => updateLang(i, { level: e.target.value })}
              >
                {LANG_LEVELS.map((lv) => <option key={lv.value} value={lv.value}>{lv.label}</option>)}
              </select>
              {languages.length > 1 && (
                <Button size="icon" variant="ghost" className="text-destructive shrink-0"
                  onClick={() => setLanguages((p) => p.filter((_, idx) => idx !== i))}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          ))}
          <Button variant="outline" size="sm" className="gap-2"
            onClick={() => setLanguages((p) => [...p, newLang()])}>
            <Plus className="w-3.5 h-3.5" /> إضافة لغة
          </Button>
        </CardContent>
      </Card>

      {/* ── Build button ──────────────────────────────────────────────────── */}
      <div className="flex gap-3">
        <Button
          className="flex-1 gap-2 py-5 text-base"
          onClick={handleBuild}
          disabled={building}
        >
          {building
            ? <RefreshCw className="w-4 h-4 animate-spin" />
            : <FileText className="w-4 h-4" />
          }
          {building ? "جاري الإنشاء..." : "إنشاء السيرة"}
        </Button>
        <Button variant="outline" onClick={() => router.push("/cv")}>إلغاء</Button>
      </div>

    </div>
  )
}
