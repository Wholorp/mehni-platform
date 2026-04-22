import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { PlanChanger } from "@/components/admin/plan-changer"

interface Props {
  params: Promise<{ id: string }>
}

export default async function AdminUserDetailPage({ params }: Props) {
  const { id } = await params

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      nameAr: true,
      email: true,
      plan: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      cvs: {
        select: {
          id: true,
          title: true,
          overallScore: true,
          language: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
      employability: {
        select: {
          score: true,
          cvScore: true,
          linkedinScore: true,
          skillsScore: true,
          certScore: true,
          updatedAt: true,
        },
      },
      linkedinScores: {
        select: {
          id: true,
          url: true,
          score: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      _count: { select: { cvs: true, analyses: true } },
    },
  })

  if (!user) notFound()

  const planLabels: Record<string, string> = {
    FREE: "مجاني",
    PRO: "احترافي",
    ENTERPRISE: "مؤسسات",
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Back */}
      <Link
        href="/admin/users"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowRight className="w-4 h-4" />
        العودة للمستخدمين
      </Link>

      {/* User info */}
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold">{user.name ?? user.email}</h1>
            <p className="text-sm text-muted-foreground mt-1" dir="ltr">{user.email}</p>
          </div>
          <span className="text-xs px-2 py-1 rounded-full bg-muted font-medium">
            {user.role === "ADMIN" ? "أدمن" : "مستخدم"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
          <div>
            <p className="text-xs text-muted-foreground">الخطة</p>
            <PlanChanger userId={user.id} currentPlan={user.plan} />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">تاريخ التسجيل</p>
            <p className="text-sm font-medium mt-1">
              {new Date(user.createdAt).toLocaleDateString("ar-SA")}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">السير الذاتية</p>
            <p className="text-sm font-medium mt-1">{user._count.cvs}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">التحليلات</p>
            <p className="text-sm font-medium mt-1">{user._count.analyses}</p>
          </div>
        </div>
      </div>

      {/* Employability Score */}
      {user.employability && (
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">درجة التوظيف</h2>
          <div className="grid grid-cols-5 gap-3">
            {[
              { label: "الإجمالي", value: user.employability.score },
              { label: "السيرة", value: user.employability.cvScore },
              { label: "LinkedIn", value: user.employability.linkedinScore },
              { label: "المهارات", value: user.employability.skillsScore },
              { label: "الشهادات", value: user.employability.certScore },
            ].map((item) => (
              <div key={item.label} className="text-center p-3 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold">{item.value ?? "—"}</p>
                <p className="text-xs text-muted-foreground mt-1">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CVs */}
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold mb-4">السير الذاتية ({user.cvs.length})</h2>
        {user.cvs.length > 0 ? (
          <div className="space-y-2">
            {user.cvs.map((cv) => (
              <div
                key={cv.id}
                className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
              >
                <div>
                  <p className="text-sm font-medium">{cv.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(cv.createdAt).toLocaleDateString("ar-SA")}
                    {" · "}
                    {cv.language === "ar" ? "عربي" : "English"}
                  </p>
                </div>
                {cv.overallScore != null && (
                  <div className="text-center">
                    <p className="text-lg font-bold">{cv.overallScore}</p>
                    <p className="text-xs text-muted-foreground">الدرجة</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">لا يوجد سير ذاتية</p>
        )}
      </div>

      {/* LinkedIn */}
      {user.linkedinScores.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold mb-4">تحليل LinkedIn</h2>
          <div className="flex items-center gap-4">
            <div className="text-center p-3 rounded-lg bg-muted/50">
              <p className="text-2xl font-bold">{user.linkedinScores[0].score}</p>
              <p className="text-xs text-muted-foreground mt-1">الدرجة</p>
            </div>
            <div className="text-sm text-muted-foreground">
              <p dir="ltr">{user.linkedinScores[0].url}</p>
              <p>{new Date(user.linkedinScores[0].createdAt).toLocaleDateString("ar-SA")}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
