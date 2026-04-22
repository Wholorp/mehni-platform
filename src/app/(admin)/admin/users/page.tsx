import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { AdminUsersSearch } from "@/components/admin/users-search"

interface Props {
  searchParams: Promise<{ search?: string; plan?: string; page?: string }>
}

export default async function AdminUsersPage({ searchParams }: Props) {
  const sp = await searchParams
  const search = sp.search ?? ""
  const plan = sp.plan ?? ""
  const page = Math.max(1, parseInt(sp.page ?? "1", 10))
  const perPage = 20

  const where: any = {}

  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ]
  }

  if (plan && ["FREE", "PRO", "ENTERPRISE"].includes(plan)) {
    where.plan = plan
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        plan: true,
        role: true,
        createdAt: true,
        _count: { select: { cvs: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    prisma.user.count({ where }),
  ])

  const totalPages = Math.ceil(total / perPage)

  const planLabels: Record<string, string> = {
    FREE: "مجاني",
    PRO: "احترافي",
    ENTERPRISE: "مؤسسات",
  }

  const planColors: Record<string, string> = {
    FREE: "bg-gray-100 text-gray-700",
    PRO: "bg-blue-100 text-blue-700",
    ENTERPRISE: "bg-primary/10 text-primary",
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">المستخدمون</h1>

      {/* Search & Filter */}
      <AdminUsersSearch currentSearch={search} currentPlan={plan} />

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="text-right px-4 py-3 font-medium">الاسم</th>
              <th className="text-right px-4 py-3 font-medium">الإيميل</th>
              <th className="text-right px-4 py-3 font-medium">الخطة</th>
              <th className="text-right px-4 py-3 font-medium">CVs</th>
              <th className="text-right px-4 py-3 font-medium">تاريخ التسجيل</th>
              <th className="text-right px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3 font-medium">{user.name ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground" dir="ltr">{user.email}</td>
                <td className="px-4 py-3">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${planColors[user.plan]}`}>
                    {planLabels[user.plan]}
                  </span>
                </td>
                <td className="px-4 py-3">{user._count.cvs}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {new Date(user.createdAt).toLocaleDateString("ar-SA")}
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/users/${user.id}`}
                    className="text-primary hover:underline text-xs"
                  >
                    التفاصيل
                  </Link>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  لا يوجد مستخدمون
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
            const params = new URLSearchParams()
            if (search) params.set("search", search)
            if (plan) params.set("plan", plan)
            params.set("page", String(p))
            return (
              <Link
                key={p}
                href={`/admin/users?${params.toString()}`}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm transition-colors ${
                  p === page
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                }`}
              >
                {p.toLocaleString("ar-SA")}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
