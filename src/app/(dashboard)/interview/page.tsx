"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { motion } from "framer-motion"
import { Sparkles, MessageCircle, ClipboardCheck, Globe, Briefcase, Target, Trash2, Loader2, AlertTriangle, Calendar } from "lucide-react"
import { AnimatePresence } from "framer-motion"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"

type Lang = "ar" | "en"
type Level = "fresh" | "junior" | "mid" | "senior"
type Mode = "PRACTICE" | "EXAM"

export default function InterviewSetupPage() {
  const router = useRouter()
  const [lang, setLang] = useState<Lang | null>(null)
  const [level, setLevel] = useState<Level>("junior")
  const [targetRole, setTargetRole] = useState("")
  const [mode, setMode] = useState<Mode>("PRACTICE")
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<any[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/interview")
      .then((r) => r.json())
      .then((j) => setHistory(j.data ?? []))
      .catch(() => {})
  }, [])

  async function deleteSession(id: string) {
    setDeletingId(id)
    try {
      const res = await fetch(`/api/interview/${id}`, { method: "DELETE" })
      if (res.ok) setHistory((h) => h.filter((x: any) => x.id !== id))
    } finally {
      setDeletingId(null)
      setConfirmId(null)
    }
  }

  async function start() {
    if (!lang) return
    setLoading(true)
    setErr(null)
    try {
      const res = await fetch("/api/interview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: lang, level, targetRole, mode }),
      })
      const j = await res.json()
      if (j?.data?.interviewId) {
        router.push(`/interview/${j.data.interviewId}`)
      } else if (j?.code === "CV_REQUIRED") {
        setErr(lang === "ar"
          ? "ارفع سيرتك الذاتية أولاً لنتمكن من تخصيص المقابلة"
          : "Upload your CV first so we can tailor the interview.")
      } else {
        setErr(j?.error ?? (lang === "ar" ? "تعذّر بدء المقابلة" : "Failed to start"))
      }
    } catch {
      setErr(lang === "ar" ? "خطأ في الشبكة" : "Network error")
    } finally {
      setLoading(false)
    }
  }

  const t = lang === "en"
    ? {
        title: "AI Mock Interview",
        subtitle: "HR + Behavioral + Role-based practice with a real coach.",
        pickLang: "Pick interview language",
        ar: "Arabic", en: "English",
        role: "Target role (optional)",
        rolePh: "e.g. Data Analyst",
        level: "Experience level",
        fresh: "Fresh graduate", junior: "Junior", mid: "Mid", senior: "Senior",
        mode: "Mode",
        practice: "Practice — retry allowed", exam: "Exam — no retries",
        start: "Start Interview",
        prev: "Previous sessions",
        none: "No sessions yet.",
      }
    : {
        title: "مقابلة تدريبية بالذكاء الاصطناعي",
        subtitle: "HR + سلوكية + حسب الدور — تدريب ومدرب مهني معاً.",
        pickLang: "اختر لغة المقابلة",
        ar: "العربية", en: "English",
        role: "الدور المستهدف (اختياري)",
        rolePh: "مثال: محلل بيانات",
        level: "مستوى الخبرة",
        fresh: "خريج حديث", junior: "مبتدئ", mid: "متوسط", senior: "أول/Senior",
        mode: "الوضع",
        practice: "تدريب — يسمح بالإعادة", exam: "اختبار — لا إعادة",
        start: "ابدأ المقابلة",
        prev: "الجلسات السابقة",
        none: "لا يوجد جلسات سابقة.",
      }

  const dirClass = lang === "en" ? "ltr" : "rtl"

  return (
    <div className={`p-3 md:p-6 space-y-5 max-w-4xl mx-auto ${dirClass}`} dir={lang === "en" ? "ltr" : "rtl"}>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="p-6 md:p-8 bg-gradient-to-bl from-primary/5 to-transparent border-primary/10">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#2863c3] flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{t.title}</h1>
              <p className="text-sm text-muted-foreground mt-1">{t.subtitle}</p>
            </div>
          </div>
        </Card>
      </motion.div>

      <Card className="p-6 space-y-5">
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <Globe className="w-4 h-4" /> {t.pickLang}
          </Label>
          <div className="flex gap-3">
            <button
              onClick={() => setLang("ar")}
              className={`flex-1 py-3 rounded-lg border-2 transition ${
                lang === "ar" ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
              }`}
            >
              العربية
            </button>
            <button
              onClick={() => setLang("en")}
              className={`flex-1 py-3 rounded-lg border-2 transition ${
                lang === "en" ? "border-primary bg-primary/10" : "border-border hover:border-primary/40"
              }`}
            >
              English
            </button>
          </div>
        </div>

        {lang && (
          <>
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Briefcase className="w-4 h-4" /> {t.role}
              </Label>
              <Input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder={t.rolePh}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Target className="w-4 h-4" /> {t.level}
                </Label>
                <Select value={level} onValueChange={(v) => setLevel(v as Level)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fresh">{t.fresh}</SelectItem>
                    <SelectItem value="junior">{t.junior}</SelectItem>
                    <SelectItem value="mid">{t.mid}</SelectItem>
                    <SelectItem value="senior">{t.senior}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4" /> {t.mode}
                </Label>
                <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PRACTICE">{t.practice}</SelectItem>
                    <SelectItem value="EXAM">{t.exam}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Button onClick={start} disabled={loading} className="w-full" size="lg">
              {loading ? "..." : t.start}
            </Button>
            {err && (
              <div className="text-sm text-destructive bg-destructive/5 border border-destructive/20 rounded-md p-3 flex items-start gap-2">
                <span>{err}</span>
                {err.includes("سيرت") || err.toLowerCase().includes("cv") ? (
                  <a href="/cv" className="underline font-medium ms-auto whitespace-nowrap">
                    {lang === "en" ? "Go to CV →" : "اذهب للسيرة ←"}
                  </a>
                ) : null}
              </div>
            )}
          </>
        )}
      </Card>

      {history.length > 0 && (
        <Card className="p-6">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <MessageCircle className="w-4 h-4" /> {lang === "en" ? "Previous sessions" : "الجلسات السابقة"}
          </h2>
          <div className="space-y-2">
            {history.map((it: any) => {
              const label = it.targetRole || (it.language === "ar" ? "مقابلة عامة" : "General interview")
              const statusTone =
                it.status === "COMPLETED" ? "bg-green-500/10 text-green-700 dark:text-green-400"
                : it.status === "ACTIVE" ? "bg-primary/10 text-primary"
                : "bg-muted text-muted-foreground"
              const statusLabel = lang === "en"
                ? (it.status === "COMPLETED" ? "Completed" : it.status === "ACTIVE" ? "Active" : "Abandoned")
                : (it.status === "COMPLETED" ? "مكتملة" : it.status === "ACTIVE" ? "جارية" : "متروكة")
              return (
                <div
                  key={it.id}
                  className="group relative flex items-center gap-3 p-3 md:p-3.5 rounded-xl border border-transparent hover:border-border hover:bg-muted/40 transition-all"
                >
                  <button
                    onClick={() => router.push(`/interview/${it.id}`)}
                    className="flex-1 text-start flex items-center gap-3 min-w-0"
                  >
                    <div className="w-9 h-9 flex-shrink-0 rounded-lg bg-gradient-to-bl from-primary/10 to-primary/5 flex items-center justify-center">
                      <MessageCircle className="w-4 h-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{label}</div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${statusTone}`}>
                          {statusLabel}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {it.language.toUpperCase()} · {it.mode === "PRACTICE" ? (lang === "en" ? "Practice" : "تدريب") : (lang === "en" ? "Exam" : "اختبار")}
                        </span>
                        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5" />
                          {new Date(it.createdAt).toLocaleDateString(lang === "en" ? "en-GB" : "ar-SA")}
                        </span>
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setConfirmId(it.id) }}
                    aria-label={lang === "en" ? "Delete session" : "حذف الجلسة"}
                    className="flex-shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <AnimatePresence>
        {confirmId && (
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-sm"
            onClick={() => !deletingId && setConfirmId(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm bg-background rounded-2xl shadow-2xl border border-border overflow-hidden"
              dir={lang === "en" ? "ltr" : "rtl"}
            >
              <div className="p-5 pb-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle className="w-5 h-5 text-destructive" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base">
                      {lang === "en" ? "Delete this session?" : "حذف هذه الجلسة؟"}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                      {lang === "en"
                        ? "This will permanently delete the interview and all its turns. This action cannot be undone."
                        : "سيتم حذف المقابلة وجميع إجاباتها نهائياً. لا يمكن التراجع عن هذا الإجراء."}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 p-4 border-t border-border bg-muted/30">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setConfirmId(null)}
                  disabled={!!deletingId}
                >
                  {lang === "en" ? "Cancel" : "إلغاء"}
                </Button>
                <Button
                  className="flex-1 bg-destructive text-white hover:bg-destructive/90"
                  onClick={() => confirmId && deleteSession(confirmId)}
                  disabled={!!deletingId}
                >
                  {deletingId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4 me-1.5" />
                      {lang === "en" ? "Delete" : "حذف"}
                    </>
                  )}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
