"use client"

import { use, useEffect, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  Sparkles, Send, RotateCcw, CheckCircle2, AlertTriangle,
  TrendingUp, Target, MessageCircle, Award, Loader2,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"

type Turn = {
  id: string
  index: number
  stage: string
  questionKind: string
  question: string
  answer: string | null
  feedback: any
  scores: any
}

type Interview = {
  id: string
  language: "ar" | "en"
  targetRole: string | null
  experienceLevel: string | null
  mode: "PRACTICE" | "EXAM"
  status: "ACTIVE" | "COMPLETED" | "ABANDONED"
  stage: string
  turns: Turn[]
  finalReport: any
}

export default function InterviewSessionPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [interview, setInterview] = useState<Interview | null>(null)
  const [answer, setAnswer] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    load()
  }, [id])

  async function load() {
    const res = await fetch(`/api/interview/${id}`)
    const j = await res.json()
    if (j?.data) setInterview(j.data)
  }

  const lang = interview?.language ?? "ar"
  const isAr = lang === "ar"

  const t = isAr
    ? {
        session: "المقابلة جارية",
        stage: "المرحلة",
        hr: "تمهيد HR", cv: "أسئلة السيرة", role: "دور/سيناريو", fu: "متابعة",
        answerPh: "اكتب إجابتك هنا...",
        send: "إرسال",
        retry: "إعادة المحاولة",
        next: "التالي",
        score: "التقييم",
        strengths: "نقاط القوة",
        weaknesses: "نقاط تحتاج تحسين",
        why: "لماذا يهم هذا السؤال؟",
        how: "كيف تُحسّن إجابتك",
        improved: "إجابة مُحسّنة مقترحة",
        flags: "ملاحظات",
        report: "التقرير النهائي",
        readiness: "جاهزية المقابلة",
        comm: "التواصل",
        ps: "حل المشكلات",
        conf: "الثقة",
        cvAl: "توافق السيرة",
        insights: "ملاحظات عامة",
        reps: "أنماط متكررة",
        career: "رؤيتك المهنية",
        back: "رجوع",
        loading: "جاري التحليل...",
      }
    : {
        session: "Interview in progress",
        stage: "Stage",
        hr: "HR warm-up", cv: "CV questions", role: "Role scenario", fu: "Follow-up",
        answerPh: "Type your answer here...",
        send: "Send",
        retry: "Retry",
        next: "Next",
        score: "Scores",
        strengths: "Strengths",
        weaknesses: "Needs improvement",
        why: "Why HR asks this",
        how: "How to improve",
        improved: "Suggested stronger answer",
        flags: "Flags",
        report: "Final Report",
        readiness: "Interview readiness",
        comm: "Communication",
        ps: "Problem solving",
        conf: "Confidence",
        cvAl: "CV alignment",
        insights: "Insights",
        reps: "Repeated mistakes",
        career: "Career direction",
        back: "Back",
        loading: "Evaluating...",
      }

  function stageLabel(s: string) {
    switch (s) {
      case "HR_WARMUP": return t.hr
      case "CV_BASED": return t.cv
      case "ROLE_BASED": return t.role
      case "FOLLOW_UP": return t.fu
      default: return s
    }
  }

  async function submit() {
    if (!interview) return
    const current = interview.turns.find((x) => !x.answer)
    if (!current || !answer.trim()) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/interview/${id}/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turnId: current.id, answer }),
      })
      const j = await res.json()
      if (j?.data?.interview) {
        setInterview(j.data.interview)
        setAnswer("")
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function retry(turnId: string) {
    if (!interview || interview.mode === "EXAM") return
    await fetch(`/api/interview/${id}/retry`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ turnId }),
    })
    setAnswer("")
    load()
  }

  if (!interview) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const answered = interview.turns.filter((x) => x.answer)
  const current = interview.turns.find((x) => !x.answer)
  const done = interview.status === "COMPLETED"
  const totalEst = interview.mode === "EXAM" ? 10 : 8
  const progress = Math.min(100, Math.round((answered.length / totalEst) * 100))

  return (
    <div
      className="p-4 md:p-8 max-w-4xl mx-auto space-y-6"
      dir={isAr ? "rtl" : "ltr"}
    >
      <Card className="p-5 bg-gradient-to-bl from-primary/5 to-transparent border-primary/10">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#2863c3] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-semibold">{t.session}</div>
              <div className="text-xs text-muted-foreground">
                {interview.targetRole || (isAr ? "مقابلة عامة" : "General")} · {interview.mode}
              </div>
            </div>
          </div>
          <div className="flex-1 max-w-xs">
            <Progress value={progress} className="h-2" />
            <div className="text-[10px] text-muted-foreground mt-1 text-center">
              {answered.length}/{totalEst}
            </div>
          </div>
        </div>
      </Card>

      <div className="space-y-4">
        {answered.map((turn) => (
          <TurnCard key={turn.id} turn={turn} t={t} stageLabel={stageLabel} isAr={isAr}
            canRetry={interview.mode === "PRACTICE"} onRetry={() => retry(turn.id)} />
        ))}
      </div>

      <AnimatePresence>
        {current && !done && (
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <Card className="p-5 space-y-4 border-primary/30">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{stageLabel(current.stage)}</Badge>
                {current.questionKind === "five_year" && (
                  <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
                    {isAr ? "سؤال مفصلي" : "High-impact"}
                  </Badge>
                )}
              </div>
              <p className="text-lg font-medium leading-relaxed">{current.question}</p>
              <Textarea
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder={t.answerPh}
                rows={6}
                disabled={submitting}
              />
              <div className="flex justify-end">
                <Button onClick={submit} disabled={submitting || !answer.trim()}>
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                      {t.loading}
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 me-2" />
                      {t.send}
                    </>
                  )}
                </Button>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {done && interview.finalReport && (
        <FinalReport report={interview.finalReport} t={t} />
      )}
    </div>
  )
}

function TurnCard({
  turn, t, stageLabel, isAr, canRetry, onRetry,
}: {
  turn: Turn
  t: any
  stageLabel: (s: string) => string
  isAr: boolean
  canRetry: boolean
  onRetry: () => void
}) {
  const fb = turn.feedback
  const sc = turn.scores
  const isFiveYear = turn.questionKind === "five_year"

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Badge variant="outline">{stageLabel(turn.stage)}</Badge>
        {isFiveYear && (
          <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
            {isAr ? "سؤال مفصلي" : "High-impact"}
          </Badge>
        )}
      </div>
      <p className="font-medium">{turn.question}</p>
      <div className="rounded-lg bg-muted/40 p-3 text-sm whitespace-pre-wrap">
        {turn.answer}
      </div>

      {fb && sc && (
        <div className="space-y-3 pt-2 border-t">
          <ScoreGrid scores={sc} isAr={isAr} />

          {fb.flags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {fb.flags.map((f: string) => (
                <Badge key={f} variant="destructive" className="text-[10px]">
                  <AlertTriangle className="w-3 h-3 me-1" />
                  {flagLabel(f, isAr)}
                </Badge>
              ))}
            </div>
          )}

          {fb.strengths?.length > 0 && (
            <Block title={t.strengths} icon={<CheckCircle2 className="w-4 h-4 text-green-600" />}>
              <ul className="list-disc ms-5 space-y-1 text-sm">
                {fb.strengths.map((s: string, i: number) => <li key={i}>{s}</li>)}
              </ul>
            </Block>
          )}

          {fb.weaknesses?.length > 0 && (
            <Block title={t.weaknesses} icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}>
              <ul className="list-disc ms-5 space-y-1 text-sm">
                {fb.weaknesses.map((s: string, i: number) => <li key={i}>{s}</li>)}
              </ul>
            </Block>
          )}

          {fb.whyItMatters && (
            <Block title={t.why} icon={<MessageCircle className="w-4 h-4 text-primary" />}>
              <p className="text-sm text-muted-foreground">{fb.whyItMatters}</p>
            </Block>
          )}

          {fb.howToImprove?.length > 0 && (
            <Block title={t.how} icon={<TrendingUp className="w-4 h-4 text-primary" />}>
              <ul className="list-disc ms-5 space-y-1 text-sm">
                {fb.howToImprove.map((s: string, i: number) => <li key={i}>{s}</li>)}
              </ul>
            </Block>
          )}

          {fb.improvedAnswer && (
            <Block title={t.improved} icon={<Sparkles className="w-4 h-4 text-primary" />}>
              <p className="text-sm whitespace-pre-wrap rounded-md bg-primary/5 p-3 border border-violet-500/10">
                {fb.improvedAnswer}
              </p>
            </Block>
          )}

          {isFiveYear && fb.fiveYearDims && (
            <Block title={isAr ? "تقييم الرؤية 5 سنوات" : "5-year dimensions"} icon={<Target className="w-4 h-4 text-primary" />}>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {Object.entries(fb.fiveYearDims).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between rounded bg-muted/40 px-2 py-1">
                    <span>{fiveYearLabel(k, isAr)}</span>
                    <span className="font-semibold">{String(v)}/5</span>
                  </div>
                ))}
              </div>
            </Block>
          )}

          {canRetry && (
            <div className="flex justify-end pt-2">
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RotateCcw className="w-3.5 h-3.5 me-1.5" />
                {t.retry}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function Block({ title, icon, children }: any) {
  return (
    <div>
      <div className="text-xs font-semibold flex items-center gap-1.5 mb-1.5">
        {icon}{title}
      </div>
      {children}
    </div>
  )
}

function ScoreGrid({ scores, isAr }: { scores: any; isAr: boolean }) {
  const keys = [
    ["relevance", isAr ? "الصلة" : "Relevance"],
    ["clarity", isAr ? "الوضوح" : "Clarity"],
    ["structure", isAr ? "التنظيم" : "Structure"],
    ["evidence", isAr ? "الأدلة" : "Evidence"],
    ["communication", isAr ? "التواصل" : "Communication"],
    ["problemSolving", isAr ? "حل المشكلات" : "Problem solving"],
    ["cvConsistency", isAr ? "توافق السيرة" : "CV consistency"],
  ]
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
      {keys.map(([k, label]) => (
        <div key={k} className="rounded-md bg-muted/40 px-2 py-1.5 text-xs flex items-center justify-between">
          <span>{label}</span>
          <span className="font-semibold">{scores[k] ?? "-"}/5</span>
        </div>
      ))}
    </div>
  )
}

function flagLabel(f: string, isAr: boolean) {
  const map: Record<string, [string, string]> = {
    insufficient_evidence: ["أدلة غير كافية", "Insufficient evidence"],
    cv_mismatch: ["عدم توافق مع السيرة", "CV mismatch"],
    generic: ["عام جداً", "Too generic"],
    unrealistic: ["غير واقعي", "Unrealistic"],
    no_direction: ["بدون اتجاه واضح", "No direction"],
    off_topic: ["خارج السؤال", "Off topic"],
  }
  return (map[f] ?? [f, f])[isAr ? 0 : 1]
}

function fiveYearLabel(k: string, isAr: boolean) {
  const map: Record<string, [string, string]> = {
    careerDirection: ["وضوح المسار", "Career direction"],
    relevance: ["الصلة بالدور", "Relevance"],
    realism: ["الواقعية", "Realism"],
    growthThinking: ["تفكير تطوّري", "Growth thinking"],
    commitmentSignal: ["الجدية", "Commitment"],
  }
  return (map[k] ?? [k, k])[isAr ? 0 : 1]
}

function FinalReport({ report, t }: { report: any; t: any }) {
  const s = report.scores ?? {}
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="p-6 space-y-5 border-primary/30 bg-gradient-to-bl from-primary/5 to-transparent">
        <div className="flex items-center gap-3">
          <Award className="w-6 h-6 text-primary" />
          <h2 className="text-xl font-bold">{t.report}</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Metric label={t.readiness} value={s.interviewReadiness} />
          <Metric label={t.comm} value={s.communication} />
          <Metric label={t.ps} value={s.problemSolving} />
          <Metric label={t.conf} value={s.confidence} />
          <Metric label={t.cvAl} value={s.cvAlignment} />
        </div>

        {report.insights?.strengths?.length > 0 && (
          <Block title={t.strengths} icon={<CheckCircle2 className="w-4 h-4 text-green-600" />}>
            <ul className="list-disc ms-5 space-y-1 text-sm">
              {report.insights.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}
            </ul>
          </Block>
        )}

        {report.insights?.weaknesses?.length > 0 && (
          <Block title={t.weaknesses} icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}>
            <ul className="list-disc ms-5 space-y-1 text-sm">
              {report.insights.weaknesses.map((x: string, i: number) => <li key={i}>{x}</li>)}
            </ul>
          </Block>
        )}

        {report.insights?.repeatedMistakes?.length > 0 && (
          <Block title={t.reps} icon={<TrendingUp className="w-4 h-4 text-amber-600" />}>
            <div className="flex flex-wrap gap-1.5">
              {report.insights.repeatedMistakes.map((f: string) => (
                <Badge key={f} variant="destructive">{f}</Badge>
              ))}
            </div>
          </Block>
        )}

        {report.careerDirectionInsight && (
          <Block title={t.career} icon={<Target className="w-4 h-4 text-primary" />}>
            <p className="text-sm p-3 rounded-md bg-primary/5 border border-violet-500/10">
              {report.careerDirectionInsight.summary}
            </p>
          </Block>
        )}
      </Card>
    </motion.div>
  )
}

function Metric({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-lg border bg-background p-3 text-center">
      <div className="text-2xl font-bold">{value ?? 0}</div>
      <div className="text-[10px] text-muted-foreground mt-0.5">{label}</div>
    </div>
  )
}
