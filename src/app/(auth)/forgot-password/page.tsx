"use client"

import { useState } from "react"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMsg(null)
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      })
      const j = await res.json()
      setMsg(j?.data?.message ?? j?.error ?? "تم")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6" dir="rtl">
      <Card className="w-full max-w-md p-8 space-y-5">
        <div>
          <h1 className="text-2xl font-bold">استعادة كلمة المرور</h1>
          <p className="text-sm text-muted-foreground mt-1">
            أدخل بريدك لنرسل لك رابط إعادة التعيين.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">البريد الإلكتروني</Label>
            <Input
              id="email" type="email" required
              value={email} onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "..." : "إرسال الرابط"}
          </Button>
        </form>
        {msg && <p className="text-sm text-center text-muted-foreground">{msg}</p>}
        <div className="text-center text-sm">
          <Link href="/sign-in" className="text-primary hover:underline">العودة لتسجيل الدخول</Link>
        </div>
      </Card>
    </div>
  )
}
