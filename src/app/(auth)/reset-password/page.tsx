"use client"

import { Suspense, useState } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

function ResetForm() {
  const params = useSearchParams()
  const router = useRouter()
  const token = params.get("token") ?? ""
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    if (password !== confirm) { setErr("كلمتا المرور غير متطابقتين"); return }
    if (password.length < 8) { setErr("يجب 8 أحرف على الأقل"); return }
    if (!token) { setErr("رابط غير صالح"); return }

    setLoading(true)
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      })
      const j = await res.json()
      if (!res.ok) { setErr(j?.error ?? "فشل"); return }
      router.push("/sign-in?reset=1")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="w-full max-w-md p-8 space-y-5">
      <h1 className="text-2xl font-bold">تعيين كلمة مرور جديدة</h1>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pw">كلمة المرور الجديدة</Label>
          <Input id="pw" type="password" required minLength={8}
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw2">تأكيد كلمة المرور</Label>
          <Input id="pw2" type="password" required minLength={8}
            value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" disabled={loading} className="w-full">
          {loading ? "..." : "حفظ"}
        </Button>
      </form>
      <div className="text-center text-sm">
        <Link href="/sign-in" className="text-primary hover:underline">العودة لتسجيل الدخول</Link>
      </div>
    </Card>
  )
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6" dir="rtl">
      <Suspense fallback={<div className="text-sm text-muted-foreground">...</div>}>
        <ResetForm />
      </Suspense>
    </div>
  )
}
