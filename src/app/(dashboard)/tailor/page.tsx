"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  FileText, RefreshCw, Download, CheckCircle2, ChevronLeft, Briefcase,
  Sparkles, TrendingUp, AlertCircle, Plus,
} from "lucide-react"
import type { CV } from "@prisma/client"

type Step = "select" | "paste" | "done"

interface TailorResult {
  tailoredId: string
  jobTitle: string
  matchBefore: number
  matchAfter: number
  keywordsInjected: string[]
  derivedSkillsAdded: string[]
  changesMade: string[]
  atsImprovements: string[]
  requiredSkills: string[]
  stillMissing: string[]
}

export default function TailorPage() {
  const [cvs,         setCvs]        = useState<CV[]>([])
  const [loading,     setLoading]    = useState(true)
  const [step,        setStep]       = useState<Step>("select")
  const [selectedCV,  setSelectedCV] = useState<CV | null>(null)
  const [jobTitle,    setJobTitle]   = useState("")
  const [jobPosting,  setJobPosting] = useState("")
  const [tailoring,   setTailoring]  = useState(false)
  const [tailorResult, setTailorResult] = useState<TailorResult | null>(null)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    fetch("/api/cv")
      .then((r) => r.json())
      .then((d) => { setCvs(d.data ?? []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  function handleSelectCV(cv: CV) {
    setSelectedCV(cv)
    setStep("paste")
  }

  async function handleTailor() {
    if (!selectedCV) return
    if (!jobPosting.trim()) { toast.error("الصق نص إعلان الوظيفة أولاً"); return }

    setTailoring(true)
    try {
      const res  = await fetch(`/api/cv/${selectedCV.id}/tailor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobTitle: jobTitle.trim() || "Target Role", jobPosting }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Tailoring failed")

      setTailorResult(data.data as TailorResult)
      setStep("done")
      toast.success("تم تخصيص السيرة الذاتية بنجاح")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل التخصيص")
    } finally {
      setTailoring(false)
    }
  }

  async function handleDownload() {
    if (!selectedCV || !tailorResult) return
    setDownloading(true)
    try {
      const role = encodeURIComponent(jobTitle || selectedCV.title)
      const res  = await fetch(`/api/cv/${selectedCV.id}/export?tailoredId=${tailorResult.tailoredId}&role=${role}`)
      if (!res.ok) throw new Error("PDF generation failed")
      const blob = await res.blob()
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement("a")
      a.href     = url
      a.download = res.headers.get("content-disposition")?.match(/filename="(.+?)"/)?.[1] ?? "Tailored_CV.pdf"
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل التنزيل")
    } finally {
      setDownloading(false)
    }
  }

  const STEPS = [
    { key: "select", label: "اختر سيرة ذاتية" },
    { key: "paste",  label: "إعلان الوظيفة" },
    { key: "done",   label: "تنزيل" },
  ]

  const activeIdx = STEPS.findIndex((s) => s.key === step)

  return (
    <div className="max-w-2xl mx-auto space-y-6">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Briefcase className="w-6 h-6" />
          خصّص السيرة للوظيفة
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          الصق إعلان الوظيفة واحصل على سيرة ذاتية مكيّفة خصيصاً لتلك الوظيفة.
        </p>
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-2 text-sm">
        {STEPS.map((s, i) => (
          <div key={s.key} className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 ${
              i === activeIdx ? "text-foreground font-medium" :
              i < activeIdx  ? "text-green-600" : "text-muted-foreground"
            }`}>
              {i < activeIdx
                ? <CheckCircle2 className="w-3.5 h-3.5" />
                : <span className="w-4 h-4 rounded-full border text-xs flex items-center justify-center
                    border-current">{i + 1}</span>
              }
              {s.label}
            </div>
            {i < STEPS.length - 1 && <ChevronLeft className="w-3.5 h-3.5 text-muted-foreground" />}
          </div>
        ))}
      </div>

      {/* ── Step 1: اختر سيرة ذاتية ─────────────────────────────────────── */}
      {step === "select" && (
        <div className="space-y-3">
          {loading ? (
            Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)
          ) : cvs.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-center text-muted-foreground">
                <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>لا توجد سير ذاتية. أنشئ أو ارفع سيرة ذاتية أولاً.</p>
              </CardContent>
            </Card>
          ) : (
            cvs.map((cv) => (
              <button
                key={cv.id}
                onClick={() => handleSelectCV(cv)}
                className="w-full text-right rounded-xl border p-4 hover:border-primary hover:bg-primary/5 transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <FileText className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{cv.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(cv.createdAt).toLocaleDateString("ar-SA")}
                      {cv.overallScore != null && ` · الدرجة: ${cv.overallScore}`}
                    </p>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* ── Step 2: إعلان الوظيفة ────────────────────────────────────────── */}
      {step === "paste" && selectedCV && (
        <div className="space-y-4">
          {/* Selected CV chip */}
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted text-sm">
            <FileText className="w-4 h-4 text-primary shrink-0" />
            <span className="font-medium">{selectedCV.title}</span>
            <button
              className="mr-auto text-muted-foreground hover:text-foreground text-xs"
              onClick={() => { setStep("select"); setSelectedCV(null) }}
            >
              تغيير
            </button>
          </div>

          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="space-y-1.5">
                <Label>
                  المسمى الوظيفي
                  <span className="text-muted-foreground text-xs me-1">(اختياري)</span>
                </Label>
                <input
                  className="w-full border rounded-md px-3 py-2 text-sm bg-background"
                  placeholder="مثال: مدير سلسلة توريد"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  dir="auto"
                />
              </div>

              <div className="space-y-1.5">
                <Label>
                  نص إعلان الوظيفة / المتطلبات
                  <span className="text-destructive me-1">*</span>
                </Label>
                <Textarea
                  rows={12}
                  placeholder={"الصق النص الكامل لإعلان الوظيفة هنا...\n\nأضف:\n- المسمى الوظيفي والمهام\n- المهارات والمؤهلات المطلوبة\n- وصف الشركة (اختياري)"}
                  value={jobPosting}
                  onChange={(e) => setJobPosting(e.target.value)}
                  dir="auto"
                />
                <p className="text-xs text-muted-foreground">
                  كلما أضفت تفاصيل أكثر، كان التخصيص أفضل.
                </p>
              </div>

              <Button
                className="w-full gap-2 py-5"
                onClick={handleTailor}
                disabled={tailoring || !jobPosting.trim()}
              >
                {tailoring
                  ? <><RefreshCw className="w-4 h-4 animate-spin" /> جاري التخصيص...</>
                  : <><Briefcase className="w-4 h-4" /> خصّص سيرتي الذاتية</>
                }
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── Step 3: نتيجة التخصيص ──────────────────────────────────────── */}
      {step === "done" && tailorResult && (
        <div className="space-y-4">
          {/* Hero: match score before → after */}
          <Card className="bg-gradient-to-bl from-primary/5 to-transparent border-primary/15">
            <CardContent className="pt-6 pb-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1">
                  <h2 className="text-xl font-bold">تم تخصيص سيرتك</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    تمت إعادة الصياغة للتطابق مع
                    {jobTitle ? ` "${jobTitle}"` : " إعلان الوظيفة"}.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-center gap-6">
                <div className="text-center">
                  <p className="text-xs text-muted-foreground mb-1">قبل</p>
                  <p className="text-3xl font-bold tabular-nums text-muted-foreground/60">
                    {tailorResult.matchBefore}%
                  </p>
                </div>
                <TrendingUp className="w-8 h-8 text-green-600" />
                <div className="text-center">
                  <p className="text-xs text-muted-foreground mb-1">بعد</p>
                  <p className="text-3xl font-bold tabular-nums text-green-600">
                    {tailorResult.matchAfter}%
                  </p>
                </div>
              </div>
              <p className="text-center text-xs text-muted-foreground mt-2">
                نسبة تطابق السيرة مع متطلبات الوظيفة
              </p>
            </CardContent>
          </Card>

          {/* Keywords injected */}
          {tailorResult.keywordsInjected.length > 0 && (
            <Card>
              <CardContent className="pt-5 pb-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-semibold">كلمات مفتاحية تم حقنها</h3>
                  <span className="text-xs text-muted-foreground">({tailorResult.keywordsInjected.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {tailorResult.keywordsInjected.map((kw, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary text-xs font-medium px-2 py-1 border border-primary/20">
                      {kw}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Derived skills added */}
          {tailorResult.derivedSkillsAdded.length > 0 && (
            <Card>
              <CardContent className="pt-5 pb-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-green-600" />
                  <h3 className="text-sm font-semibold">مهارات أُبرزت من سيرتك</h3>
                  <span className="text-xs text-muted-foreground">({tailorResult.derivedSkillsAdded.length})</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  هذه المهارات ظاهرة في خبراتك لكن لم تكن مدرجة صراحة — أضفناها لقائمة المهارات.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {tailorResult.derivedSkillsAdded.map((s, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-md bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 text-xs font-medium px-2 py-1 border border-green-200 dark:border-green-900">
                      {s}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Changes made */}
          {tailorResult.changesMade.length > 0 && (
            <Card>
              <CardContent className="pt-5 pb-5 space-y-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-600" />
                  <h3 className="text-sm font-semibold">التعديلات المطبّقة</h3>
                </div>
                <ul className="space-y-1.5 text-sm">
                  {tailorResult.changesMade.map((c, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="w-1 h-1 rounded-full bg-foreground/40 mt-2 flex-shrink-0" />
                      <span className="text-muted-foreground">{c}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {/* Still missing */}
          {tailorResult.stillMissing.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/10 dark:border-amber-900">
              <CardContent className="pt-5 pb-5 space-y-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <h3 className="text-sm font-semibold">متطلبات ما زالت ناقصة</h3>
                  <span className="text-xs text-muted-foreground">({tailorResult.stillMissing.length})</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  هذه المهارات في الإعلان لكن لا توجد في سيرتك — فكر في تطويرها لتعزيز فرصتك.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {tailorResult.stillMissing.map((s, i) => (
                    <span key={i} className="inline-flex items-center rounded-md bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-medium px-2 py-1 border border-amber-200 dark:border-amber-900">
                      {s}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-3 sticky bottom-4 bg-background/80 backdrop-blur p-2 rounded-lg">
            <Button className="gap-2 w-full py-5" onClick={handleDownload} disabled={downloading}>
              {downloading
                ? <RefreshCw className="w-4 h-4 animate-spin" />
                : <Download className="w-4 h-4" />
              }
              {downloading ? "جاري إنشاء PDF..." : "تنزيل السيرة المخصصة"}
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setStep("select")
                setSelectedCV(null)
                setJobPosting("")
                setJobTitle("")
                setTailorResult(null)
              }}
            >
              تخصيص سيرة أخرى
            </Button>
          </div>
        </div>
      )}

    </div>
  )
}
