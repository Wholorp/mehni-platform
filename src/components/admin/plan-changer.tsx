"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

interface Props {
  userId: string
  currentPlan: string
}

const planLabels: Record<string, string> = {
  FREE: "مجاني",
  PRO: "احترافي",
  ENTERPRISE: "مؤسسات",
}

export function PlanChanger({ userId, currentPlan }: Props) {
  const router = useRouter()
  const [plan, setPlan] = useState(currentPlan)
  const [loading, setLoading] = useState(false)

  async function handleChange(newPlan: string) {
    if (newPlan === plan) return
    if (!confirm(`تغيير الخطة إلى ${planLabels[newPlan]}؟`)) return

    setLoading(true)
    try {
      const res = await fetch(`/api/admin/users/${userId}/plan`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: newPlan }),
      })
      if (res.ok) {
        setPlan(newPlan)
        router.refresh()
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <select
      value={plan}
      onChange={(e) => handleChange(e.target.value)}
      disabled={loading}
      className="mt-1 px-2 py-1 rounded-md border border-border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
    >
      <option value="FREE">مجاني</option>
      <option value="PRO">احترافي</option>
      <option value="ENTERPRISE">مؤسسات</option>
    </select>
  )
}
