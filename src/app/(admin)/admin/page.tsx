import { prisma } from "@/lib/prisma"
import {
  Users, FileText, BarChart3, UserPlus,
  TrendingUp, ArrowLeft,
} from "lucide-react"
import Link from "next/link"
import { FreeModeToggle } from "@/components/admin/free-mode-toggle"

async function getFreeMode(): Promise<{ enabled: boolean; updatedAt: string | null }> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: "free_mode_enabled" },
  })
  return {
    enabled: row?.value === "true",
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
  }
}

async function getStats() {
  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)

  const [
    totalUsers,
    totalCVs,
    totalAnalyses,
    newUsersLast7Days,
    newUsersPrev7Days,
    planGroups,
    recentUsers,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.cV.count(),
    prisma.analysis.count(),
    prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    prisma.user.count({
      where: { createdAt: { gte: fourteenDaysAgo, lt: sevenDaysAgo } },
    }),
    prisma.user.groupBy({ by: ["plan"], _count: { plan: true } }),
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        plan: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ])

  const planDistribution: Record<string, number> = {
    FREE: 0,
    PRO: 0,
    ENTERPRISE: 0,
  }
  for (const g of planGroups) {
    planDistribution[g.plan] = g._count.plan
  }

  return {
    totalUsers,
    totalCVs,
    totalAnalyses,
    newUsersLast7Days,
    newUsersPrev7Days,
    planDistribution,
    recentUsers,
  }
}

function growthPercent(current: number, previous: number): string | null {
  if (previous === 0) return current > 0 ? "+100%" : null
  const pct = Math.round(((current - previous) / previous) * 100)
  if (pct === 0) return null
  return pct > 0 ? `+${pct}%` : `${pct}%`
}

export default async function AdminStatsPage() {
  const [stats, freeMode] = await Promise.all([getStats(), getFreeMode()])
  const growth = growthPercent(stats.newUsersLast7Days, stats.newUsersPrev7Days)

  const cards = [
    {
      label: "إجمالي المستخدمين",
      value: stats.totalUsers,
      icon: Users,
      iconBg: "bg-blue-500/10",
      iconColor: "text-blue-600",
    },
    {
      label: "مستخدمون جدد (٧ أيام)",
      value: stats.newUsersLast7Days,
      icon: UserPlus,
      iconBg: "bg-emerald-500/10",
      iconColor: "text-emerald-600",
      badge: growth,
    },
    {
      label: "السير الذاتية",
      value: stats.totalCVs,
      icon: FileText,
      iconBg: "bg-primary/10",
      iconColor: "text-primary",
    },
    {
      label: "التحليلات",
      value: stats.totalAnalyses,
      icon: BarChart3,
      iconBg: "bg-orange-500/10",
      iconColor: "text-orange-600",
    },
  ]

  const planLabels: Record<string, string> = {
    FREE: "مجاني",
    PRO: "احترافي",
    ENTERPRISE: "مؤسسات",
  }

  const planColors: Record<string, string> = {
    FREE: "bg-gray-500",
    PRO: "bg-blue-500",
    ENTERPRISE: "bg-primary",
  }

  const planBadgeColors: Record<string, string> = {
    FREE: "bg-gray-100 text-gray-700",
    PRO: "bg-blue-100 text-blue-700",
    ENTERPRISE: "bg-primary/10 text-primary",
  }

  const maxPlan = Math.max(...Object.values(stats.planDistribution), 1)

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">نظرة عامة</h1>
        <p className="text-muted-foreground text-sm mt-1">
          إحصائيات منصة مهني —{" "}
          {new Date().toLocaleDateString("ar-SA", {
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </p>
      </div>

      {/* Free-mode toggle — platform-wide quota bypass */}
      <FreeModeToggle
        initialEnabled={freeMode.enabled}
        initialUpdatedAt={freeMode.updatedAt}
      />

      {/* Stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-border bg-card p-5 hover:shadow-sm transition-shadow"
          >
            <div className="flex items-center justify-between mb-3">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center ${card.iconBg}`}
              >
                <card.icon className={`w-5 h-5 ${card.iconColor}`} />
              </div>
              {card.badge && (
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    card.badge.startsWith("+")
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {card.badge}
                </span>
              )}
            </div>
            <p className="text-2xl font-bold tabular-nums">
              {card.value.toLocaleString("ar-SA")}
            </p>
            <p className="text-sm text-muted-foreground mt-0.5">{card.label}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Plan distribution */}
        <div className="lg:col-span-2 rounded-xl border border-border bg-card p-6">
          <h2 className="text-base font-semibold mb-5">توزيع الخطط</h2>
          <div className="space-y-4">
            {Object.entries(stats.planDistribution).map(([plan, count]) => {
              const pct = Math.round((count / (stats.totalUsers || 1)) * 100)
              return (
                <div key={plan}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-medium">
                      {planLabels[plan] ?? plan}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm tabular-nums font-semibold">
                        {count.toLocaleString("ar-SA")}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        ({pct}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${planColors[plan]}`}
                      style={{
                        width: `${Math.max((count / maxPlan) * 100, 2)}%`,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Recent Users */}
        <div className="lg:col-span-3 rounded-xl border border-border bg-card p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold">أحدث المستخدمين</h2>
            <Link
              href="/admin/users"
              className="text-xs text-primary hover:underline flex items-center gap-1"
            >
              عرض الكل
              <ArrowLeft className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-3">
            {stats.recentUsers.map((user) => (
              <Link
                key={user.id}
                href={`/admin/users/${user.id}`}
                className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-muted/40 transition-colors group"
              >
                <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                  {(user.name ?? user.email)?.[0]?.toUpperCase() ?? "?"}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {user.name ?? "—"}
                  </p>
                  <p
                    className="text-xs text-muted-foreground truncate"
                    dir="ltr"
                  >
                    {user.email}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span
                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${planBadgeColors[user.plan]}`}
                  >
                    {planLabels[user.plan]}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(user.createdAt).toLocaleDateString("ar-SA")}
                  </span>
                </div>
              </Link>
            ))}
            {stats.recentUsers.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                لا يوجد مستخدمون بعد
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
