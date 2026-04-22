"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Gift, Loader2, ShieldAlert } from "lucide-react"

interface Props {
  initialEnabled: boolean
  initialUpdatedAt: string | null
}

export function FreeModeToggle({ initialEnabled, initialUpdatedAt }: Props) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt)
  const [loading, setLoading] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  async function apply(next: boolean) {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/free-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      })
      if (!res.ok) throw new Error(await res.text())
      const { data } = (await res.json()) as { data: { enabled: boolean } }
      setEnabled(data.enabled)
      setUpdatedAt(new Date().toISOString())
      toast.success(
        data.enabled
          ? "تم تفعيل الوضع المجاني للجميع"
          : "تم إيقاف الوضع المجاني — رجعت حدود الباقات"
      )
    } catch (err) {
      toast.error("فشل التحديث — حاول مرة ثانية")
      console.error(err)
    } finally {
      setLoading(false)
      setConfirmOpen(false)
    }
  }

  function onClickToggle() {
    // Turning OFF is riskier (users hit quotas again) — confirm first.
    if (enabled) setConfirmOpen(true)
    else apply(true)
  }

  return (
    <div
      className={`rounded-xl border p-5 transition-colors ${
        enabled
          ? "border-emerald-500/40 bg-emerald-500/5"
          : "border-border bg-card"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
              enabled ? "bg-emerald-500/15" : "bg-primary/10"
            }`}
          >
            <Gift
              className={`w-5 h-5 ${enabled ? "text-emerald-600" : "text-primary"}`}
            />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-semibold">الوضع المجاني للجميع</h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              يجعل كل ميزات المنصة متاحة لجميع المستخدمين المسجّلين بدون اشتراك.
              الحدود الشهرية (CV / تخصيص / مقابلة / match) تُتجاهل بالكامل.
            </p>
            {updatedAt && (
              <p className="text-[10px] text-muted-foreground mt-1.5">
                آخر تحديث: {new Date(updatedAt).toLocaleString("ar-SA")}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClickToggle}
          disabled={loading}
          aria-pressed={enabled}
          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed ${
            enabled
              ? "bg-emerald-500 focus:ring-emerald-500"
              : "bg-muted focus:ring-primary"
          }`}
        >
          <span className="sr-only">تفعيل الوضع المجاني</span>
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
              enabled ? "translate-x-1" : "translate-x-6"
            }`}
          />
          {loading && (
            <Loader2 className="absolute inset-0 m-auto w-3 h-3 animate-spin text-white" />
          )}
        </button>
      </div>

      {enabled && (
        <div className="mt-4 flex items-start gap-2 text-[11px] text-emerald-700 bg-emerald-500/10 rounded-lg px-3 py-2">
          <ShieldAlert className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>
            فعّال الآن — كل المستخدمين يصلون للميزات بدون قيود. استخدم الزر لإيقاف
            الوضع وإرجاع حدود الباقات.
          </span>
        </div>
      )}

      {confirmOpen && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-50 p-3">
          <p className="text-xs font-medium text-amber-900 mb-2">
            هل أنت متأكد؟ إيقاف الوضع المجاني سيُعيد حدود الباقات فوراً لجميع
            المستخدمين.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => apply(false)}
              disabled={loading}
              className="flex-1 text-xs font-medium bg-amber-600 text-white rounded-md py-1.5 hover:bg-amber-700 disabled:opacity-50"
            >
              {loading ? "جارٍ الإيقاف…" : "نعم، أوقف"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              disabled={loading}
              className="flex-1 text-xs font-medium bg-white border border-amber-300 text-amber-900 rounded-md py-1.5 hover:bg-amber-50 disabled:opacity-50"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
