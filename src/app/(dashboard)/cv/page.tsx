"use client"

import { useEffect, useState, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ScoreRing } from "@/components/dashboard/score-ring"
import { toast } from "sonner"
import Link from "next/link"
import {
  Upload, FileText, Trash2, RefreshCw,
  AlertCircle, CheckCircle2, Clock, Plus, Download, Pencil, Sparkles,
} from "lucide-react"
import type { CV } from "@prisma/client"

function ScoreBar({ label, score }: { label: string; score: number | null }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{score ?? "—"}</span>
      </div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${score ?? 0}%` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className={`h-full rounded-full ${
            (score ?? 0) >= 75 ? "bg-green-500" :
            (score ?? 0) >= 50 ? "bg-primary" :
            (score ?? 0) >= 25 ? "bg-orange-400" : "bg-red-500"
          }`}
        />
      </div>
    </div>
  )
}

export default function CVPage() {
  const [cvs, setCVs]           = useState<CV[]>([])
  const [loading, setLoading]   = useState(true)
  const [uploading, setUploading] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadingFile, setUploadingFile] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState<string | null>(null)
  const [fixing, setFixing] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function loadCVs() {
    const res  = await fetch("/api/cv")
    const data = await res.json()
    setCVs(data.data ?? [])
    setLoading(false)
  }

  useEffect(() => { loadCVs() }, [])

  const ACCEPTED_EXT = [".pdf", ".docx"]

  function validateFile(file: File): string | null {
    const name = file.name.toLowerCase()
    const ok = ACCEPTED_EXT.some((ext) => name.endsWith(ext))
    if (!ok) return "نوع الملف غير مدعوم. الرجاء رفع PDF أو DOCX فقط."
    // 10MB guard — mirrors typical backend limit.
    if (file.size > 10 * 1024 * 1024) return "حجم الملف يتجاوز 10 ميغابايت."
    return null
  }

  async function uploadFile(file: File) {
    const err = validateFile(file)
    if (err) {
      setUploadError(err)
      toast.error(err)
      return
    }

    setUploadError(null)
    setUploadingFile(file.name)
    setUploading(true)

    const form = new FormData()
    form.append("file", file)
    form.append("title", file.name.replace(/\.[^.]+$/, ""))

    try {
      const res  = await fetch("/api/cv", { method: "POST", body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success("تم الرفع — جاري التحليل...")
      await loadCVs()
      setUploadingFile(null)
    } catch (e) {
      const msg = e instanceof Error ? e.message : "فشل الرفع"
      setUploadError(msg)
      toast.error(msg)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) uploadFile(file)
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (file) uploadFile(file)
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    if (!dragActive) setDragActive(true)
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    // Only clear when leaving the dropzone itself, not child elements.
    if (e.currentTarget === e.target) setDragActive(false)
  }

  async function handleAnalyze(cvId: string) {
    setAnalyzing(cvId)
    try {
      const res  = await fetch(`/api/cv/${cvId}/analyze`, { method: "POST" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success("اكتمل التحليل")
      await loadCVs()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل التحليل")
    } finally {
      setAnalyzing(null)
    }
  }

  async function handleAutoFix(cvId: string) {
    if (!confirm("سيقوم الذكاء الاصطناعي بإعادة صياغة الأقسام الضعيفة من سيرتك. هل تريد المتابعة؟")) return
    setFixing(cvId)
    try {
      const res  = await fetch(`/api/cv/${cvId}/auto-fix`, { method: "POST" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(data.data?.message ?? "تم تحسين سيرتك")
      await loadCVs()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل حل المشكلات")
    } finally {
      setFixing(null)
    }
  }

  async function handleDownload(cv: CV) {
    setDownloading(cv.id)
    try {
      const role = encodeURIComponent(cv.title)
      const res  = await fetch(`/api/cv/${cv.id}/export?role=${role}`)
      if (!res.ok) throw new Error("PDF generation failed")
      const blob = await res.blob()
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement("a")
      a.href     = url
      a.download = res.headers.get("content-disposition")?.match(/filename="(.+?)"/)?.[1] ?? `${cv.title}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed")
    } finally {
      setDownloading(null)
    }
  }

  async function handleDelete(cvId: string) {
    if (!confirm("هل تريد حذف هذه السيرة الذاتية؟")) return
    try {
      const res = await fetch(`/api/cv/${cvId}`, { method: "DELETE" })
      if (!res.ok) throw new Error("فشل الحذف")
      toast.success("تم الحذف")
      setCVs((prev) => prev.filter((c) => c.id !== cvId))
    } catch {
      toast.error("فشل حذف السيرة الذاتية")
    }
  }

  const issues = (cv: CV) => (cv.issues as Array<{ severity: string; message: string; messageAr?: string }>) ?? []
  const fixes  = (cv: CV) => (cv.fixes  as Array<{ fix: string; fixAr?: string; priority: string; impact: number }>) ?? []

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">سِيَري الذاتية</h1>
          <p className="text-muted-foreground mt-1">أنشئ سيرتك الذاتية أو ارفع سيرة موجودة لتحليلها</p>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={handleUpload}
          />
          <Link href="/cv/create">
            <Button variant="outline" className="gap-2">
              <Plus className="w-4 h-4" />
              بناء سيرة
            </Button>
          </Link>
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} className="gap-2">
            {uploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? "جاري الرفع..." : "رفع سيرة"}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      ) : cvs.length === 0 ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-10">
          <Link href="/cv/create">
            <div className="rounded-2xl border-2 border-primary p-6 cursor-pointer hover:bg-primary/5 transition-colors">
              <div className="flex items-center gap-3 mb-2">
                <Plus className="w-6 h-6 text-primary" />
                <span className="font-semibold text-lg">أنشئ سيرة ذاتية ATS من الصفر</span>
              </div>
              <p className="text-sm text-muted-foreground">أدخل بياناتك واحصل على سيرة ذاتية نظيفة متوافقة مع أنظمة ATS</p>
            </div>
          </Link>
          <div
            role="button"
            tabIndex={0}
            aria-disabled={uploading}
            onClick={() => !uploading && fileRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !uploading) {
                e.preventDefault()
                fileRef.current?.click()
              }
            }}
            onDragEnter={handleDragOver}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={[
              "w-full rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer mt-2 select-none",
              dragActive
                ? "border-primary bg-primary/10"
                : uploadError
                ? "border-red-400 bg-red-50 dark:bg-red-950/20"
                : uploading
                ? "border-primary/60 bg-primary/5 cursor-wait"
                : "border-border hover:border-primary/40 hover:bg-muted/40",
            ].join(" ")}
          >
            {uploading ? (
              <>
                <RefreshCw className="w-8 h-8 text-primary mx-auto mb-3 animate-spin" />
                <p className="font-medium">جاري رفع: {uploadingFile}</p>
                <p className="text-sm text-muted-foreground mt-1">يرجى الانتظار...</p>
              </>
            ) : uploadError ? (
              <>
                <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
                <p className="font-medium text-red-600 dark:text-red-400">{uploadError}</p>
                <div className="flex items-center justify-center gap-2 mt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation()
                      setUploadError(null)
                      setUploadingFile(null)
                    }}
                    className="gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    مسح
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation()
                      setUploadError(null)
                      fileRef.current?.click()
                    }}
                    className="gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    إعادة المحاولة
                  </Button>
                </div>
              </>
            ) : dragActive ? (
              <>
                <Upload className="w-8 h-8 text-primary mx-auto mb-3" />
                <p className="font-medium text-primary">أفلت الملف هنا</p>
                <p className="text-sm text-muted-foreground mt-1">PDF أو DOCX</p>
              </>
            ) : (
              <>
                <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
                <p className="font-medium">لديك سيرة ذاتية؟ ارفعها هنا</p>
                <p className="text-sm text-muted-foreground mt-1">
                  اسحب وأفلت الملف أو اضغط للاختيار — PDF أو DOCX
                </p>
              </>
            )}
          </div>
        </motion.div>
      ) : (
        <AnimatePresence>
          <div className="space-y-4">
            {cvs.map((cv) => (
              <motion.div
                key={cv.id}
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
              >
                <Card className="overflow-hidden">
                  <CardHeader className="pb-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <FileText className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <CardTitle className="text-base">{cv.title}</CardTitle>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {new Date(cv.createdAt).toLocaleDateString("ar-SA")}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {cv.isProcessing ? (
                          <Badge variant="secondary" className="gap-1">
                            <Clock className="w-3 h-3 animate-spin" />
                            جاري التحليل
                          </Badge>
                        ) : (cv as CV & { processingError?: string | null }).processingError ? (
                          <Badge variant="destructive" className="gap-1">
                            <AlertCircle className="w-3 h-3" />
                            فشل التحليل
                          </Badge>
                        ) : cv.overallScore != null ? (
                          <Badge variant="outline" className="gap-1 text-green-600 border-green-200">
                            <CheckCircle2 className="w-3 h-3" />
                            تم التحليل
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="gap-1">
                            <AlertCircle className="w-3 h-3" />
                            لم يُحلَّل
                          </Badge>
                        )}

                        {/* Edit */}
                        <Link href={`/cv/${cv.id}/edit`}>
                          <Button size="sm" variant="outline" className="gap-1">
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </Button>
                        </Link>

                        {/* Download PDF */}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownload(cv)}
                          disabled={downloading === cv.id}
                          className="gap-1"
                        >
                          {downloading === cv.id
                            ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            : <Download className="w-3.5 h-3.5" />
                          }
                          {downloading === cv.id ? "جاري التحميل..." : "تحميل PDF"}
                        </Button>

                        {!cv.isProcessing && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleAnalyze(cv.id)}
                            disabled={analyzing === cv.id}
                            className="gap-1"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${analyzing === cv.id ? "animate-spin" : ""}`} />
                            {analyzing === cv.id ? "جاري التحليل..." : "تحليل"}
                          </Button>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(cv.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  {cv.overallScore != null && (
                    <CardContent className="pt-0 space-y-6">
                      <div className="flex items-center gap-8">
                        <ScoreRing score={cv.overallScore} size={88} strokeWidth={7} label="الإجمالي" />
                        <div className="flex-1 grid grid-cols-2 gap-3">
                          <ScoreBar label="ATS"              score={cv.atsScore} />
                          <ScoreBar label="الهيكل"           score={cv.structureScore} />
                          <ScoreBar label="المحتوى"          score={cv.contentScore} />
                          <ScoreBar label="السوق السعودي"   score={cv.saudiMarketScore} />
                        </div>
                      </div>

                      {issues(cv).slice(0, 3).length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium">أبرز المشكلات</p>
                            <Button
                              size="sm"
                              onClick={() => handleAutoFix(cv.id)}
                              disabled={fixing === cv.id || analyzing === cv.id}
                              className="gap-1.5 h-8"
                            >
                              <Sparkles className={`w-3.5 h-3.5 ${fixing === cv.id ? "animate-pulse" : ""}`} />
                              {fixing === cv.id ? "جاري الحل..." : "حل المشكلات"}
                            </Button>
                          </div>
                          {issues(cv).slice(0, 3).map((issue, i) => (
                            <div key={i} className="flex items-start gap-2 text-sm">
                              <AlertCircle className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                                issue.severity === "critical" ? "text-red-500" :
                                issue.severity === "high"     ? "text-orange-500" : "text-yellow-500"
                              }`} />
                              <span className="text-muted-foreground">{issue.messageAr ?? issue.message}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {fixes(cv).slice(0, 2).length > 0 && (
                        <div className="space-y-2">
                          <p className="text-sm font-medium">الإصلاحات المقترحة</p>
                          {fixes(cv).slice(0, 2).map((fix, i) => (
                            <div key={i} className="flex items-start gap-2 text-sm">
                              <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                              <span className="text-muted-foreground">{fix.fixAr ?? fix.fix}</span>
                              <Badge variant="secondary" className="text-xs ml-auto">
                                +{fix.impact} نقطة
                              </Badge>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex gap-2 pt-2 border-t border-border">
                        <Link href="/tailor" className="flex-1">
                          <Button variant="outline" size="sm" className="w-full gap-2">
                            خصّص لوظيفة
                          </Button>
                        </Link>
                        <Link href="/cv/create" className="flex-1">
                          <Button size="sm" className="w-full gap-2">
                            <Plus className="w-3.5 h-3.5" />
                            بناء سيرة جديدة
                          </Button>
                        </Link>
                      </div>
                    </CardContent>
                  )}
                </Card>
              </motion.div>
            ))}
          </div>
        </AnimatePresence>
      )}
    </div>
  )
}
