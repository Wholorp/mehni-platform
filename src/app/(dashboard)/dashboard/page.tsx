"use client"

import { useEffect, useState } from "react"
import { motion } from "framer-motion"
import Link from "next/link"
import { useSession } from "next-auth/react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ScoreRing } from "@/components/dashboard/score-ring"
import {
  FileText, Briefcase, Target, TrendingUp,
  Plus, Upload, RefreshCw, Sparkles,
  Award, ArrowLeft, Zap,
} from "lucide-react"

interface DashboardStats {
  cvCount: number
  latestCVScore: number | null
  employabilityScore: number | null
}

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return "مساء الخير"
  if (hour < 12) return "صباح الخير"
  if (hour < 17) return "مرحباً"
  return "مساء الخير"
}

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
}
const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45 } },
}

export default function DashboardPage() {
  const { data: session } = useSession()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  async function load(isRefresh = false) {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const [cvRes, scoreRes] = await Promise.all([
        fetch("/api/cv"),
        fetch("/api/score"),
      ])
      const cvData = await cvRes.json()
      const scoreData = await scoreRes.json()

      const cvs: Array<{ overallScore?: number }> = cvData.data ?? []
      const score = scoreData.data

      setStats({
        cvCount: cvs.length,
        latestCVScore: cvs[0]?.overallScore ?? null,
        employabilityScore: score?.score ?? null,
      })
    } catch {
      setStats({ cvCount: 0, latestCVScore: null, employabilityScore: null })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { load() }, [])

  const firstName = session?.user?.name?.split(" ")[0] ?? ""

  const quickActions = [
    {
      label: "بناء سيرة ذاتية",
      desc: "أنشئ سيرة احترافية متوافقة مع ATS",
      href: "/cv/create",
      icon: FileText,
      gradient: "from-primary/10 to-primary/5",
      iconBg: "bg-primary/10",
      iconColor: "text-primary",
    },
    {
      label: "خصّص للوظيفة",
      desc: "عدّل سيرتك لتناسب وظيفة محددة",
      href: "/tailor",
      icon: Briefcase,
      gradient: "from-primary/10 to-primary/5",
      iconBg: "bg-primary/10",
      iconColor: "text-primary",
    },
    {
      label: "درجة التوظيف",
      desc: "اكتشف جاهزيتك لسوق العمل",
      href: "/score",
      icon: TrendingUp,
      gradient: "from-orange-500/10 to-orange-500/5",
      iconBg: "bg-orange-500/10",
      iconColor: "text-orange-500",
    },
  ]

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* ── Greeting + Refresh ──────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-start justify-between gap-4"
      >
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight">
            {getGreeting()}
            {firstName ? `, ${firstName}` : ""} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            {new Date().toLocaleDateString("ar-SA", {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => load(true)}
          disabled={refreshing}
          className="gap-2 h-9 flex-shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          تحديث
        </Button>
      </motion.div>

      {/* ── Hero CTA ────────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="relative overflow-hidden rounded-xl bg-[#2863c3] p-6 sm:p-8"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,0.15),transparent_60%)]" />
        <div className="absolute -bottom-8 -right-8 w-32 h-32 rounded-full bg-white/5 blur-2xl" />
        <div className="absolute top-5 left-5 z-0">
          <Sparkles className="w-7 h-7 text-white/25" />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="text-white">
            <h2 className="text-xl sm:text-2xl font-bold leading-tight">ابدأ رحلتك المهنية</h2>
            <p className="text-sm opacity-80 mt-2 max-w-md leading-relaxed">
              أنشئ سيرة ذاتية احترافية متوافقة مع أنظمة ATS وجاهزة لسوق العمل السعودي
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <Link href="/cv/create">
              <Button className="gap-2 w-full sm:w-auto font-semibold bg-white text-primary hover:bg-white/90 shadow-sm h-10 px-5 rounded-lg">
                <Plus className="w-4 h-4" />
                أنشئ سيرة
              </Button>
            </Link>
            <Link href="/cv">
              <Button className="gap-2 w-full sm:w-auto font-semibold bg-white/15 text-white hover:bg-white/25 backdrop-blur-sm border border-white/20 h-10 px-5 rounded-lg">
                <Upload className="w-4 h-4" />
                ارفع سيرتك
              </Button>
            </Link>
          </div>
        </div>
      </motion.div>

      {/* ── Stats Cards ─────────────────────────────────────── */}
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="grid sm:grid-cols-3 gap-4"
      >
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[120px] rounded-xl" />
          ))
        ) : (
          <>
            {/* CV Count */}
            <motion.div variants={item}>
              <Card className="relative overflow-hidden rounded-xl border border-border/60 shadow-sm hover:shadow-md transition-shadow">
                <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full -translate-y-8 translate-x-8" />
                <CardContent className="p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">السير الذاتية</p>
                      <p className="text-3xl font-bold tabular-nums leading-none mt-2">{stats?.cvCount ?? 0}</p>
                      <p className="text-xs text-muted-foreground mt-2">سيرة ذاتية مُنشأة</p>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <FileText className="w-6 h-6 text-primary" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* CV Score */}
            <motion.div variants={item}>
              <Card className="relative overflow-hidden rounded-xl border border-border/60 shadow-sm hover:shadow-md transition-shadow">
                <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full -translate-y-8 translate-x-8" />
                <CardContent className="p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">درجة السيرة</p>
                      {stats?.latestCVScore != null ? (
                        <>
                          <p className="text-3xl font-bold tabular-nums leading-none mt-2">{stats.latestCVScore}</p>
                          <p className="text-xs text-muted-foreground mt-2">من ١٠٠</p>
                        </>
                      ) : (
                        <>
                          <p className="text-3xl font-bold text-muted-foreground/40 leading-none mt-2">—</p>
                          <p className="text-xs text-muted-foreground mt-2">لا توجد سيرة بعد</p>
                        </>
                      )}
                    </div>
                    {stats?.latestCVScore != null ? (
                      <ScoreRing score={stats.latestCVScore} size={48} strokeWidth={4} showLabel={false} />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <Award className="w-6 h-6 text-primary" />
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Employability Score */}
            <motion.div variants={item}>
              <Card className="relative overflow-hidden rounded-xl border border-border/60 shadow-sm hover:shadow-md transition-shadow">
                <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full -translate-y-8 translate-x-8" />
                <CardContent className="p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">درجة التوظيف</p>
                      {stats?.employabilityScore != null ? (
                        <>
                          <p className="text-3xl font-bold tabular-nums leading-none mt-2">{stats.employabilityScore}</p>
                          <p className="text-xs text-muted-foreground mt-2">جاهزية سوق العمل</p>
                        </>
                      ) : (
                        <>
                          <p className="text-3xl font-bold text-muted-foreground/40 leading-none mt-2">—</p>
                          <p className="text-xs text-muted-foreground mt-2">لم تُحسب بعد</p>
                        </>
                      )}
                    </div>
                    {stats?.employabilityScore != null ? (
                      <ScoreRing score={stats.employabilityScore} size={48} strokeWidth={4} showLabel={false} />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                        <TrendingUp className="w-6 h-6 text-emerald-500" />
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </>
        )}
      </motion.div>

      {/* ── Quick Actions ───────────────────────────────────── */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <Zap className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">إجراءات سريعة</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions.map((action, i) => (
            <motion.div
              key={action.href}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.07 }}
            >
              <Link href={action.href} className="block group h-full">
                <div className={`h-full rounded-xl border border-border/60 bg-gradient-to-bl ${action.gradient} p-5 transition-all hover:border-border hover:shadow-md`}>
                  <div className={`w-10 h-10 rounded-lg ${action.iconBg} flex items-center justify-center mb-4`}>
                    <action.icon className={`w-5 h-5 ${action.iconColor}`} />
                  </div>
                  <p className="text-sm font-semibold leading-tight">{action.label}</p>
                  <p className="text-xs text-muted-foreground leading-relaxed mt-1.5">{action.desc}</p>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── Empty state CTA ─────────────────────────────────── */}
      {!loading && (stats?.cvCount ?? 0) === 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="rounded-xl border-2 border-dashed border-border p-10 text-center"
        >
          <div className="w-16 h-16 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-5">
            <FileText className="w-8 h-8 text-primary" />
          </div>
          <h3 className="text-lg font-semibold leading-tight mb-2">ابدأ برفع سيرتك الذاتية</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto leading-relaxed">
            ارفع سيرتك الذاتية للحصول على تحليل فوري وخطة تحسين مخصصة للسوق السعودي
          </p>
          <Link href="/cv">
            <Button className="gap-2 h-10 px-5 rounded-lg">
              <Plus className="w-4 h-4" />
              رفع سيرة ذاتية
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
        </motion.div>
      )}
    </div>
  )
}
