"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Search } from "lucide-react"

interface Props {
  currentSearch: string
  currentPlan: string
}

export function AdminUsersSearch({ currentSearch, currentPlan }: Props) {
  const router = useRouter()
  const [search, setSearch] = useState(currentSearch)

  function apply(newSearch?: string, newPlan?: string) {
    const params = new URLSearchParams()
    const s = newSearch ?? search
    const p = newPlan ?? currentPlan
    if (s) params.set("search", s)
    if (p) params.set("plan", p)
    router.push(`/admin/users?${params.toString()}`)
  }

  return (
    <div className="flex items-center gap-3">
      <div className="relative flex-1 max-w-sm">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
          placeholder="بحث بالاسم أو الإيميل..."
          className="w-full pr-9 pl-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      <select
        value={currentPlan}
        onChange={(e) => apply(undefined, e.target.value)}
        className="px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
      >
        <option value="">كل الخطط</option>
        <option value="FREE">مجاني</option>
        <option value="PRO">احترافي</option>
        <option value="ENTERPRISE">مؤسسات</option>
      </select>
    </div>
  )
}
