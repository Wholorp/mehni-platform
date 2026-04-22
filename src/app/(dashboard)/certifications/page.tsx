"use client"

import { useEffect, useState } from "react"
import { motion } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import Link from "next/link"
import {
  Award, ExternalLink, RefreshCw, FileText,
  CheckCircle2, TrendingUp, Sparkles,
} from "lucide-react"
import type { CertificationRecommendation } from "@/types"
import type { CV } from "@prisma/client"

type ExtendedRec = CertificationRecommendation & {
  acronym?: string
  priceSAR?: number
  isFree?: boolean
  field?: string
}

const PRIORITY_META: Record<string, { label: string; color: string; dot: string }> = {
  urgent: { label: "عاجل", color: "bg-red-500/10 text-red-600 border-red-200",     dot: "bg-red-500" },
  high:   { label: "مهم",  color: "bg-orange-500/10 text-orange-600 border-orange-200", dot: "bg-orange-500" },
  medium: { label: "مفيد", color: "bg-blue-500/10 text-blue-600 border-blue-200",   dot: "bg-blue-500" },
  low:    { label: "اختياري", color: "bg-muted text-muted-foreground border-border", dot: "bg-muted-foreground" },
}

const LEVEL_AR: Record<string, string> = {
  beginner:     "مبتدئ",
  intermediate: "متوسط",
  advanced:     "متقدم",
  professional: "احترافي",
}

export default function CertificationsPage() {
  const [cvs, setCVs] = useState<CV[]>([])
  const [selectedCvId, setSelectedCvId] = useState<string | null>(null)
  const [recs, setRecs] = useState<ExtendedRec[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Load user's CVs on mount
  useEffect(() => {
    async function init() {
      try {
        const res = await fetch("/api/cv")
        const data = await res.json()
        const list: CV[] = data.data ?? []
        setCVs(list)
        if (list.length > 0) {
          setSelectedCvId(list[0].id)
        } else {
          setLoading(false)
        }
      } catch {
        setLoading(false)
      }
    }
    init()
  }, [])

  // Load recommendations whenever selectedCvId changes
  useEffect(() => {
    if (!selectedCvId) return
    loadRecs(selectedCvId, false)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCvId])

  async function loadRecs(cvId: string, isRefresh: boolean) {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const res = await fetch(`/api/recommendations?cvId=${cvId}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setRecs(data.data ?? [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل التحميل")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const urgent = recs.filter((r) => r.priority === "urgent")
  const rest   = recs.filter((r) => r.priority !== "urgent")

  return (
    <div className="max-w-5xl mx-auto space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">الشهادات الموصى بها</h1>
          <p className="text-muted-foreground mt-1">
            بناءً على مهاراتك — شهادات تستطيع الحصول عليها الآن أو بتدريب بسيط
          </p>
        </div>

        {/* CV selector + refresh */}
        <div className="flex items-center gap-2">
          {cvs.length > 1 && (
            <select
              className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={selectedCvId ?? ""}
              onChange={(e) => setSelectedCvId(e.target.value)}
            >
              {cvs.map((cv) => (
                <option key={cv.id} value={cv.id}>{cv.title}</option>
              ))}
            </select>
          )}
          {selectedCvId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadRecs(selectedCvId, true)}
              disabled={refreshing}
              className="gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              تحديث
            </Button>
          )}
        </div>
      </div>

      {/* No CV state */}
      {!loading && cvs.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-border p-16 text-center">
          <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">لا توجد سيرة ذاتية</h3>
          <p className="text-muted-foreground mb-6">
            ارفع أو أنشئ سيرة ذاتية لتتمكن من رؤية توصيات الشهادات المناسبة لمهاراتك
          </p>
          <div className="flex justify-center gap-3">
            <Link href="/cv/create">
              <Button size="sm">بناء سيرة ذاتية</Button>
            </Link>
            <Link href="/cv">
              <Button size="sm" variant="outline">رفع سيرة ذاتية</Button>
            </Link>
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Sparkles className="w-4 h-4 text-primary animate-pulse" />
            يحلل الذكاء الاصطناعي سيرتك الذاتية ويختار أنسب الشهادات...
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-52 rounded-xl" />
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {!loading && recs.length > 0 && (
        <>
          {/* Summary bar */}
          {(() => {
            // Detect unique fields across recommendations to show detected specialisation
            const fields = [...new Set(recs.map((r) => r.field).filter(Boolean))]
            const FIELD_AR: Record<string, string> = {
              Management: "إدارة الأعمال", Engineering: "الهندسة",
              IT: "تقنية المعلومات", MIS: "نظم المعلومات",
              Finance: "المالية", Accounting: "المحاسبة",
              HR: "الموارد البشرية", ProjectManagement: "إدارة المشاريع",
              Marketing: "التسويق", Healthcare: "الرعاية الصحية",
              Hospitality: "الضيافة",
            }
            return (
              <div className="flex items-center gap-4 p-4 rounded-xl bg-muted/50 border border-border flex-wrap">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-yellow-500" />
                  <span className="text-sm font-medium">{recs.length} شهادة موصى بها</span>
                </div>
                {fields.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-muted-foreground">التخصص المكتشف:</span>
                    {fields.slice(0, 3).map((f) => (
                      <span key={f} className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                        {FIELD_AR[f!] ?? f}
                      </span>
                    ))}
                  </div>
                )}
                {urgent.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500" />
                    <span className="text-sm text-red-600">{urgent.length} عاجلة</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground mr-auto">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  مرتّبة بالذكاء الاصطناعي
                </div>
              </div>
            )
          })()}

          {/* Urgent section */}
          {urgent.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                يُنصح بها بشدة
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {urgent.map((rec, i) => (
                  <CertCard key={rec.id} rec={rec} index={i} />
                ))}
              </div>
            </section>
          )}

          {/* Rest */}
          {rest.length > 0 && (
            <section className="space-y-3">
              {urgent.length > 0 && (
                <h2 className="text-base font-semibold text-muted-foreground">توصيات أخرى</h2>
              )}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {rest.map((rec, i) => (
                  <CertCard key={rec.id} rec={rec} index={urgent.length + i} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* Empty results (CV exists but no matches) */}
      {!loading && cvs.length > 0 && recs.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-border p-16 text-center">
          <Award className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">لا توجد توصيات حالياً</h3>
          <p className="text-muted-foreground">
            تأكد أن سيرتك الذاتية تحتوي على مهاراتك المهنية
          </p>
          <Link href={`/cv/${cvs[0]?.id}/edit`} className="mt-4 inline-block">
            <Button variant="outline" size="sm">تحديث السيرة الذاتية</Button>
          </Link>
        </div>
      )}
    </div>
  )
}

function CertCard({ rec, index }: { rec: ExtendedRec; index: number }) {
  const priority = PRIORITY_META[rec.priority] ?? PRIORITY_META.medium
  const levelAr  = rec.level ? (LEVEL_AR[rec.level] ?? rec.level) : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="h-full"
    >
      <Card className="h-full flex flex-col hover:border-primary/30 transition-colors">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-yellow-500/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Award className="w-4 h-4 text-yellow-500" />
              </div>
              <div>
                <CardTitle className="text-sm leading-snug">
                  {rec.acronym ? (
                    <span>
                      <span className="font-bold">{rec.acronym}</span>
                      <span className="text-muted-foreground font-normal text-xs block mt-0.5">
                        {rec.nameAr ?? rec.name}
                      </span>
                    </span>
                  ) : (
                    rec.nameAr ?? rec.name
                  )}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">{rec.provider}</p>
              </div>
            </div>
            <Badge className={`text-xs flex-shrink-0 ${priority.color}`} variant="outline">
              {priority.label}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-0 flex flex-col gap-3 flex-1">
          <p className="text-sm text-muted-foreground">{rec.why}</p>

          {rec.skills.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {rec.skills.slice(0, 3).map((s) => (
                <Badge key={s} variant="secondary" className="text-xs">{s}</Badge>
              ))}
              {rec.skills.length > 3 && (
                <Badge variant="secondary" className="text-xs">+{rec.skills.length - 3}</Badge>
              )}
            </div>
          )}

          <div className="mt-auto pt-2 border-t border-border space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                {levelAr && <Badge variant="outline" className="text-xs">{levelAr}</Badge>}
                <span className="flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" />
                  {rec.saudiRelevance}/10
                </span>
              </div>
              {rec.isFree ? (
                <span className="text-green-600 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> مجاني
                </span>
              ) : rec.priceSAR != null ? (
                <span className="flex items-center gap-1">
                  <svg width="16" height="16" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" fill="currentColor">
                    <path d="m6.836 8.468 2.595-.55q-.045.454-.236.876l-2.589.55q.04-.46.23-.876Zm2.359-1.325-2.589.55v-1.65l-.808.173v.916q0 .123-.068.224l-.421.623q-.168.242-.45.298l-2.29.489q.045-.455.236-.876l2.184-.466v-1.04l-2.038.433q.045-.455.235-.87l1.803-.388V2.353q.342-.416.809-.68v3.718l.808-.174v-2.46q.343-.415.803-.68v2.971l2.022-.432q-.045.455-.236.876l-1.786.382v.82l2.022-.427q-.045.46-.236.876Z"/>
                  </svg>
                  {rec.priceSAR.toLocaleString()}
                </span>
              ) : null}
            </div>

            {rec.url && (
              <a
                href={rec.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs text-primary hover:underline"
              >
                الموقع الرسمي <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
