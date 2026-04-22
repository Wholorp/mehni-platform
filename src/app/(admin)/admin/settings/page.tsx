"use client"

import { useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, Save, Eye, EyeOff, CreditCard, Mail, Shield } from "lucide-react"

interface Setting {
  key: string
  value: string
  updatedAt: string
}

const SETTING_GROUPS = [
  {
    title: "بوابة الدفع — Telr",
    icon: CreditCard,
    settings: [
      { key: "telr_store_id", label: "Store ID", type: "text", placeholder: "مثال: 12345" },
      { key: "telr_auth_key", label: "Auth Key", type: "secret", placeholder: "مفتاح المصادقة" },
      { key: "telr_test_mode", label: "وضع الاختبار", type: "toggle", placeholder: "" },
      { key: "telr_webhook_secret", label: "Webhook Secret", type: "secret", placeholder: "سر التحقق" },
    ],
  },
  {
    title: "البريد الإلكتروني — Resend",
    icon: Mail,
    settings: [
      { key: "resend_api_key", label: "Resend API Key", type: "secret", placeholder: "re_..." },
      { key: "email_from", label: "عنوان المُرسل", type: "text", placeholder: "مهني <noreply@mehni.sa>" },
    ],
  },
]

export default function AdminSettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [visible, setVisible] = useState<Record<string, boolean>>({})

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((r) => r.json())
      .then((d) => {
        const v: Record<string, string> = {}
        for (const s of (d.data ?? []) as Setting[]) v[s.key] = s.value
        setValues(v)
      })
      .finally(() => setLoading(false))
  }, [])

  async function save(key: string) {
    setSaving(key)
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: values[key] ?? "" }),
      })
      if (!res.ok) {
        const d = await res.json()
        alert(d.error ?? "فشل الحفظ")
      }
    } catch {
      alert("فشل الاتصال")
    } finally {
      setSaving(null)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Shield className="w-6 h-6 text-[#2863c3]" />
          إعدادات النظام
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          إدارة مفاتيح API وإعدادات بوابة الدفع والبريد
        </p>
      </div>

      {SETTING_GROUPS.map((group) => (
        <Card key={group.title}>
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <group.icon className="w-4 h-4 text-[#2863c3]" />
              {group.title}
            </div>

            {group.settings.map((s) => (
              <div key={s.key} className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{s.label}</label>
                {s.type === "toggle" ? (
                  <div className="flex items-center gap-3">
                    <Button
                      size="sm"
                      variant={values[s.key] !== "false" ? "default" : "outline"}
                      onClick={() => {
                        const next = values[s.key] === "false" ? "true" : "false"
                        setValues({ ...values, [s.key]: next })
                      }}
                    >
                      {values[s.key] !== "false" ? "مُفعّل (Test)" : "إنتاج (Live)"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => save(s.key)}
                      disabled={saving === s.key}
                    >
                      {saving === s.key ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={s.type === "secret" && !visible[s.key] ? "password" : "text"}
                        placeholder={s.placeholder}
                        value={values[s.key] ?? ""}
                        onChange={(e) => setValues({ ...values, [s.key]: e.target.value })}
                        dir="ltr"
                        className="text-sm"
                      />
                      {s.type === "secret" && (
                        <button
                          type="button"
                          className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          onClick={() => setVisible({ ...visible, [s.key]: !visible[s.key] })}
                        >
                          {visible[s.key] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => save(s.key)}
                      disabled={saving === s.key}
                    >
                      {saving === s.key ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
