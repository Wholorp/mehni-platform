"use client"

import { useEffect, useMemo, useState } from "react"
import { motion } from "framer-motion"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { CalendarDays, MapPin, Award, Search, Sparkles } from "lucide-react"

interface Conference {
  id: string
  slug: string
  nameAr: string
  specialties: string[]
  frequency: string
  monthAr: string | null
  city: string | null
  hasCert: boolean
  certType: string | null
  notesAr: string
}

const SPECIALTY_FILTERS: Array<{ label: string; slugs: string[] }> = [
  { label: "الكل", slugs: [] },
  { label: "تقنية", slugs: ["computer-science","software-engineering","information-technology","data-science","cybersecurity"] },
  { label: "هندسة", slugs: ["mechanical-engineering","electrical-engineering","civil-engineering","industrial-engineering","chemical-engineering","petroleum-engineering","electronics-engineering"] },
  { label: "أعمال ومالية", slugs: ["business-administration","accounting","finance","economics","marketing","human-resources","supply-chain","logistics","operations-management"] },
  { label: "صحة", slugs: ["medicine","dentistry","pharmacy","nursing"] },
  { label: "إعلام وفنون", slugs: ["mass-communication","journalism","graphic-design","fine-arts"] },
  { label: "قانون وتربية", slugs: ["law","education","psychology","islamic-studies"] },
  { label: "سياحة وعقارات", slugs: ["tourism","hospitality-management","real-estate"] },
]

export default function ConferencesPage() {
  const [all, setAll] = useState<Conference[]>([])
  const [relevant, setRelevant] = useState<Conference[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState("")
  const [activeFilter, setActiveFilter] = useState(0)
  const [onlyCert, setOnlyCert] = useState(false)

  useEffect(() => {
    Promise.all([
      fetch("/api/conferences").then((r) => r.json()),
      fetch("/api/conferences?relevant=true").then((r) => r.json()),
    ])
      .then(([allRes, relRes]) => {
        if (Array.isArray(allRes.data)) setAll(allRes.data)
        if (Array.isArray(relRes.data)) setRelevant(relRes.data)
      })
      .finally(() => setLoading(false))
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const activeSlugs = SPECIALTY_FILTERS[activeFilter]?.slugs ?? []
    return all.filter((c) => {
      if (onlyCert && !c.hasCert) return false
      if (activeSlugs.length > 0) {
        if (!c.specialties.some((s) => activeSlugs.includes(s))) return false
      }
      if (q) {
        const hay = `${c.nameAr} ${c.notesAr} ${c.city ?? ""} ${c.monthAr ?? ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [all, query, activeFilter, onlyCert])

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <CalendarDays className="w-6 h-6 text-primary" />
          المؤتمرات والملتقيات
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          دليل شامل لأبرز المؤتمرات السعودية السنوية عبر ٢٣ تخصصاً. أولوية للمؤتمرات المعتمدة التي تمنح شهادات تعليم مستمر.
        </p>
      </div>

      {relevant.length > 0 ? (
        <Card className="border-primary/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              مقترحة لسيرتك
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            {relevant.slice(0, 4).map((c) => (
              <ConferenceRow key={c.id} c={c} highlight />
            ))}
          </CardContent>
        </Card>
      ) : !loading ? (
        <Card className="border-dashed">
          <CardContent className="py-6">
            <p className="text-xs text-muted-foreground leading-relaxed text-center">
              لا يوجد في دليلنا الحالي مؤتمر متخصص في مجالك. استعرض الكل أدناه أو ارجع لاحقاً بعد تحديث الدليل.
            </p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">استعرض الكل</CardTitle>
          <div className="mt-3 space-y-3">
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث باسم المؤتمر، مدينة، أو نص ملاحظة..."
                className="w-full h-10 ps-9 pe-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:border-primary transition"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {SPECIALTY_FILTERS.map((f, i) => (
                <button
                  key={f.label}
                  onClick={() => setActiveFilter(i)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition ${
                    i === activeFilter
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border hover:bg-muted"
                  }`}
                >
                  {f.label}
                </button>
              ))}
              <label className="flex items-center gap-1.5 text-xs cursor-pointer ms-auto">
                <input
                  type="checkbox"
                  checked={onlyCert}
                  onChange={(e) => setOnlyCert(e.target.checked)}
                  className="accent-primary"
                />
                معتمدة فقط
              </label>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              لا نتائج. جرّب بحثاً آخر أو قم بإزالة الفلاتر.
            </p>
          ) : (
            filtered.map((c) => <ConferenceRow key={c.id} c={c} />)
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function ConferenceRow({ c, highlight }: { c: Conference; highlight?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-lg border p-3 transition ${
        highlight ? "border-primary/30 bg-primary/5" : "border-border hover:bg-muted/30"
      }`}
    >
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
    </motion.div>
  )
}
