"use client"

import { useEffect, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ScoreRing } from "@/components/dashboard/score-ring"
import { toast } from "sonner"
import { RefreshCw, AlertTriangle, CheckCircle2, Clock, Briefcase, CheckCircle, AlertCircle, GraduationCap, Sparkles, ChevronDown, CalendarDays, MapPin, Award } from "lucide-react"
import type { EmployabilityResult, Blocker, ActionItem, CareerPathRecommendation, CareerPathConfidence } from "@/types"

interface Conference {
  id: string
  slug: string
  nameAr: string
  frequency: string
  monthAr: string | null
  city: string | null
  hasCert: boolean
  certType: string | null
  notesAr: string
}

interface StoredScore extends EmployabilityResult {
  updatedAt: string
  stale?: boolean
}

const CATEGORY_COLOR: Record<string, string> = {
  cv: "bg-primary/10 text-primary",
  linkedin: "bg-sky-500/10 text-sky-500",
  skills: "bg-primary/10 text-primary",
  certification: "bg-yellow-500/10 text-yellow-500",
  networking: "bg-emerald-500/10 text-emerald-500",
}

const CATEGORY_LABEL: Record<string, string> = {
  cv: "السيرة الذاتية",
  linkedin: "LinkedIn",
  skills: "المهارات",
  certification: "الشهادات",
  networking: "التواصل",
}

const CONFIDENCE_META: Record<CareerPathConfidence, {
  labelAr: string
  badgeClass: string
  ringClass: string
  Icon: typeof CheckCircle
}> = {
  verified: {
    labelAr: "جاهز للتقديم",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    ringClass: "ring-emerald-500/30",
    Icon: CheckCircle,
  },
  build_toward: {
    labelAr: "طوّر نفسك",
    badgeClass: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
    ringClass: "ring-amber-500/20",
    Icon: Sparkles,
  },
}

function MatchRing({ percent, confidence }: { percent: number; confidence: CareerPathConfidence }) {
  const r = 22
  const c = 2 * Math.PI * r
  const offset = c - (c * percent) / 100
  const color = confidence === "verified" ? "stroke-emerald-500" : "stroke-amber-500"
  return (
    <div className="relative w-14 h-14 flex-shrink-0">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} className="fill-none stroke-muted" strokeWidth="4" />
        <circle
          cx="28" cy="28" r={r}
          className={`fill-none ${color} transition-all duration-700`}
          strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-xs font-bold tabular-nums">{percent}%</span>
      </div>
    </div>
  )
}

function CareerPathCard({ path, defaultOpen }: { path: CareerPathRecommendation; defaultOpen?: boolean }) {
  const [expanded, setExpanded] = useState(defaultOpen ?? false)
  const meta = CONFIDENCE_META[path.confidence]
  const Icon = meta.Icon

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-border bg-card overflow-hidden"
    >
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full p-4 flex items-center gap-4 text-start hover:bg-muted/30 transition"
      >
        <MatchRing percent={path.matchPercent} confidence={path.confidence} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-sm leading-tight">{path.nameAr}</h3>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
              <Icon className="w-2.5 h-2.5 inline-block me-1" />
              {meta.labelAr}
            </span>
            {path.source === "ai-generated" && (
              <span
                title="مسار تولّد ديناميكياً بالذكاء الاصطناعي — تحقّق من تفاصيله قبل اعتماده"
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30"
              >
                مقترح ذكي
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
            {path.reasonAr}
          </p>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-muted-foreground flex-shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-1 space-y-3 border-t border-border/50">
              {path.evidenceFoundAr.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle className="w-3 h-3" />
                    دليل من سيرتك
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {path.evidenceFoundAr.map((e, i) => (
                      <span key={i} className="text-[11px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-md">
                        ✓ {e}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {path.missingAr.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3 h-3" />
                    ينقصك لرفع المطابقة
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {path.missingAr.map((m, i) => (
                      <span key={i} className="text-[11px] bg-orange-500/10 text-orange-700 dark:text-orange-300 px-2 py-0.5 rounded-md">
                        ○ {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {path.nextStepsAr.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-primary flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3" />
                    خطوات تطبيقية
                  </p>
                  <ol className="text-xs text-muted-foreground space-y-1 ps-5 list-decimal leading-relaxed">
                    {path.nextStepsAr.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              )}

              <div className="pt-1 text-[10px] text-muted-foreground/70">
                مطابقة قائمة على {path.matchedWeight} نقطة من {path.totalWeight} ممكنة.
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function CareerPathsSection({ paths }: { paths: CareerPathRecommendation[] }) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? paths : paths.slice(0, 3)
  const verifiedCount = paths.filter((p) => p.confidence === "verified").length

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-primary" />
          أين يمكنك العمل؟
        </CardTitle>
        <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
          مسارات حقيقية مبنية على أدلة موثقة في سيرتك — كل توصية تأتي مع نسبة مطابقة شفافة وما ينقصك لرفعها.
        </p>
        {paths.length > 0 && (
          <div className="flex items-center gap-3 mt-2 text-[11px]">
            {verifiedCount > 0 && (
              <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle className="w-3 h-3" /> {verifiedCount} جاهز للتقديم
              </span>
            )}
            <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400">
              <Sparkles className="w-3 h-3" /> {paths.length - verifiedCount} للتطوير
            </span>
          </div>
        )}
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        {paths.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-border p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mx-auto">
              <Briefcase className="w-6 h-6 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold text-sm">لا توجد أدلة كافية بعد</p>
              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed max-w-sm mx-auto">
                لن نقترح وظائف بدون دليل واضح. ابدأ ببناء سجلك المهني:
              </p>
            </div>
            <ul className="text-xs text-muted-foreground space-y-1 max-w-xs mx-auto text-start ps-5 list-disc">
              <li>أضف مهارات تقنية محددة (SAP، Python، Salesforce ...)</li>
              <li>اذكر أي تدريب صيفي أو مشروع تطبيقي</li>
              <li>أكمل شهادة احترافية ولو واحدة (PMP، Google Ads، CompTIA...)</li>
            </ul>
          </div>
        ) : (
          <>
            {visible.map((p, i) => (
              <CareerPathCard key={p.id} path={p} defaultOpen={i === 0} />
            ))}
            {paths.length > 3 && (
              <button
                onClick={() => setShowAll((v) => !v)}
                className="w-full text-xs text-primary hover:underline py-2"
              >
                {showAll ? "إخفاء" : `عرض الكل (${paths.length})`}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function ActionCard({ item }: { item: ActionItem }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
      <span className={`px-2 py-0.5 rounded text-xs font-medium flex-shrink-0 ${CATEGORY_COLOR[item.category] ?? ""}`}>
        {CATEGORY_LABEL[item.category] ?? item.category}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm">{item.taskAr ?? item.task}</p>
      </div>
      <Badge variant="secondary" className="text-xs flex-shrink-0">+{item.estimatedImpact}</Badge>
    </div>
  )
}

function ConferencesSection({ items }: { items: Conference[] }) {
  if (items.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-primary" />
            مؤتمرات ولقاءات ذات صلة
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <p className="text-xs text-muted-foreground leading-relaxed">
            لم نجد مؤتمراً سعوياً متخصصاً في مجالك ضمن دليلنا الحالي. نضيف مؤتمرات جديدة شهرياً — راجع صفحة <a href="/conferences" className="text-primary underline">المؤتمرات</a> لاستعراض جميع التخصصات.
          </p>
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-primary" />
          مؤتمرات ولقاءات ذات صلة
        </CardTitle>
        <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
          لقاءات سعودية معتمدة تواصل بها مهنياً، تحصل على شهادات تعليم مستمر، وتظهر في الصورة أمام شركات التوظيف.
        </p>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        {items.map((c) => (
          <div key={c.id} className="rounded-lg border border-border p-3 hover:bg-muted/30 transition">
            <div className="flex items-start gap-2 flex-wrap">
              <h4 className="font-semibold text-sm leading-tight flex-1 min-w-[180px]">{c.nameAr}</h4>
              {c.hasCert && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 flex items-center gap-1">
                  <Award className="w-2.5 h-2.5" />
                  {c.certType ?? "شهادة معتمدة"}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
              <span className="flex items-center gap-1">
                <CalendarDays className="w-3 h-3" />
                {c.frequency}
                {c.monthAr ? ` — ${c.monthAr}` : ""}
              </span>
              {c.city && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {c.city}
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">{c.notesAr}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function ScorePage() {
  const [score, setScore] = useState<StoredScore | null>(null)
  const [loading, setLoading] = useState(true)
  const [calculating, setCalculating] = useState(false)
  const [conferences, setConferences] = useState<Conference[]>([])

  async function loadScore() {
    const res = await fetch("/api/score")
    const data = await res.json()
    setScore(data.data)
    setLoading(false)
    if (data.data?.stale) {
      handleCalculate({ silent: true })
    }
  }

  async function loadConferences() {
    try {
      const res = await fetch("/api/conferences?relevant=true")
      const data = await res.json()
      if (Array.isArray(data.data)) setConferences(data.data)
    } catch {}
  }

  useEffect(() => { loadScore(); loadConferences() }, [])

  async function handleCalculate(opts?: { silent?: boolean }) {
    setCalculating(true)
    try {
      const res = await fetch("/api/score", { method: "POST" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setScore(data.data)
      if (!opts?.silent) toast.success("تم حساب درجة التوظيف")
      else toast.success("تم تحديث الدرجة تلقائياً بعد تعديل سيرتك")
    } catch (err) {
      if (!opts?.silent) toast.error(err instanceof Error ? err.message : "فشل الحساب")
    } finally {
      setCalculating(false)
    }
  }

  const plan = score?.improvementPlan as EmployabilityResult["improvementPlan"] | undefined

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">درجة التوظيف</h1>
          <p className="text-muted-foreground mt-1">
            درجة شاملة تقيس مدى جاهزيتك للسوق السعودي
          </p>
        </div>
        <Button onClick={() => handleCalculate()} disabled={calculating} className="gap-2">
          <RefreshCw className={`w-4 h-4 ${calculating ? "animate-spin" : ""}`} />
          {calculating ? "جاري الحساب..." : "إعادة الحساب"}
        </Button>
      </div>

      {score?.stale && !calculating && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm dark:bg-amber-950/20 dark:border-amber-900 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>سيرتك تحدّثت — جاري إعادة حساب الدرجة تلقائياً.</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : !score ? (
        <div className="rounded-2xl border-2 border-dashed border-border p-16 text-center">
          <AlertTriangle className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">لم تُحسب الدرجة بعد</h3>
          <p className="text-muted-foreground mb-6">
            احسب درجتك الآن — تحتاج سيرة ذاتية محللة على الأقل
          </p>
          <Button onClick={() => handleCalculate()} disabled={calculating} className="gap-2">
            {calculating ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
            {calculating ? "جاري الحساب..." : "احسب الدرجة"}
          </Button>
        </div>
      ) : (
        <AnimatePresence>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            {/* Main Score */}
            <Card>
              <CardContent className="p-6">
                <div className="flex flex-wrap items-center gap-8">
                  <ScoreRing score={score.score} size={110} strokeWidth={9} label="درجة التوظيف" />
                  <div className="grid grid-cols-2 gap-4 flex-1">
                    {[
                      { label: "السيرة الذاتية", value: score.cvScore, weight: "٣٥٪", hint: null as string | null },
                      { label: "LinkedIn", value: score.linkedinScore, weight: "٢٥٪", hint: score.linkedinScore == null ? "لم يُحلَّل بعد" : null },
                      { label: "المهارات", value: score.skillsScore, weight: "٢٥٪", hint: null },
                      { label: "الشهادات", value: score.certScore, weight: "١٥٪", hint: null },
                    ].map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">{item.label}</span>
                          <span className="font-medium">{item.value == null ? (item.hint ?? "—") : item.value}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${item.value ?? 0}%` }}
                            transition={{ duration: 0.8, ease: "easeOut" }}
                            className={`h-full rounded-full ${item.value == null ? "bg-muted-foreground/40" : "bg-primary"}`}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground">وزن {item.weight}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Blockers */}
            {(score.blockers as Blocker[]).length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-orange-500" />
                    العوائق الرئيسية
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0 space-y-3">
                  {(score.blockers as Blocker[]).map((b, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-orange-50 dark:bg-orange-950/20">
                      <AlertTriangle className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                        b.impact === "high" ? "text-red-500" :
                        b.impact === "medium" ? "text-orange-500" : "text-yellow-500"
                      }`} />
                      <div>
                        <p className="font-medium text-sm">{b.title}</p>
                        <p className="text-muted-foreground text-xs mt-0.5">{b.description}</p>
                        <p className="text-primary text-xs mt-1 font-medium">الحل: {b.fix}</p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Where You Can Work */}
            <CareerPathsSection paths={(score.careerPaths as CareerPathRecommendation[] | undefined) ?? []} />

            {/* Saudi Conferences & Meetings */}
            <ConferencesSection items={conferences} />

            {/* Action Plan */}
            {plan && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">خطة التحسين</h2>

                <div className="grid md:grid-cols-3 gap-4">
                  {/* 24h */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Clock className="w-4 h-4 text-red-500" />
                        خلال ٢٤ ساعة
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-2">
                      {plan.next24h.map((item, i) => (
                        <ActionCard key={i} item={item} />
                      ))}
                    </CardContent>
                  </Card>

                  {/* 7 days */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Clock className="w-4 h-4 text-orange-500" />
                        خلال ٧ أيام
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-2">
                      {plan.next7days.map((item, i) => (
                        <ActionCard key={i} item={item} />
                      ))}
                    </CardContent>
                  </Card>

                  {/* 30 days */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-green-500" />
                        خلال ٣٠ يوم
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-2">
                      {plan.next30days.map((item, i) => (
                        <ActionCard key={i} item={item} />
                      ))}
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  )
}
