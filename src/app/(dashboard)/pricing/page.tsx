"use client"

import { useState } from "react"
import { useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { motion } from "framer-motion"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Check, Crown, Zap, Loader2, X, AlertCircle } from "lucide-react"

interface PlanInfo {
  id: "FREE" | "PRO" | "ENTERPRISE"
  name: string
  price: string
  period: string
  description: string
  features: string[]
  notIncluded?: string[]
  popular?: boolean
}

const PLANS: PlanInfo[] = [
  {
    id: "FREE",
    name: "مجاني",
    price: "0",
    period: "مجاناً للأبد",
    description: "ابدأ مجاناً واكتشف المنصة",
    features: [
      "سيرة ذاتية واحدة",
      "3 تحليلات شهرياً",
      "3 تصديرات PDF",
      "الشهادات الموصى بها",
      "درجة التوظيف",
    ],
    notIncluded: [
      "تخصيص للوظائف",
      "المقابلات التدريبية",
      "مطابقة الوظائف",
    ],
  },
  {
    id: "PRO",
    name: "احترافي",
    price: "49",
    period: "شهرياً",
    description: "للباحثين الجادين عن عمل",
    popular: true,
    features: [
      "10 سير ذاتية",
      "تحليلات غير محدودة",
      "10 تخصيصات شهرياً",
      "10 مقابلات تدريبية",
      "25 مطابقة وظائف",
      "تصديرات PDF غير محدودة",
      "كل ميزات الباقة المجانية",
    ],
  },
  {
    id: "ENTERPRISE",
    name: "احترافي+",
    price: "99",
    period: "شهرياً",
    description: "بدون حدود — للمحترفين",
    features: [
      "سير ذاتية غير محدودة",
      "كل الميزات بدون حدود",
      "مقابلات تدريبية غير محدودة",
      "تخصيصات غير محدودة",
      "مطابقة وظائف غير محدودة",
      "أولوية في الدعم",
      "كل ميزات الباقة الاحترافية",
    ],
  },
]

function PricingContent() {
  const searchParams = useSearchParams()
  const paymentStatus = searchParams.get("payment")
  const [loading, setLoading] = useState<string | null>(null)

  async function handleSubscribe(planId: string) {
    if (planId === "FREE") return
    setLoading(planId)
    try {
      const res = await fetch("/api/payment/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planId }),
      })
      const data = await res.json()
      if (data.data?.paymentUrl) {
        window.location.href = data.data.paymentUrl
      } else {
        alert(data.error ?? "حدث خطأ")
        setLoading(null)
      }
    } catch {
      alert("فشل الاتصال")
      setLoading(null)
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center space-y-3"
      >
        <h1 className="text-3xl font-bold">اختر الباقة المناسبة</h1>
        <p className="text-muted-foreground max-w-lg mx-auto">
          ابدأ مجاناً وترقّى متى ما احتجت. جميع الأسعار بالريال السعودي.
        </p>
      </motion.div>

      {paymentStatus === "cancelled" && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
          <AlertCircle className="w-4 h-4" />
          تم إلغاء عملية الدفع
        </div>
      )}
      {paymentStatus === "declined" && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <X className="w-4 h-4" />
          تم رفض الدفع — يرجى المحاولة بطريقة أخرى
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        {PLANS.map((plan, i) => (
          <motion.div
            key={plan.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
          >
            <Card className={`relative overflow-hidden h-full ${
              plan.popular ? "border-2 border-[#2863c3] shadow-lg" : "border border-border"
            }`}>
              {plan.popular && (
                <div className="absolute top-0 left-0 right-0 bg-[#2863c3] text-white text-center text-xs font-bold py-1.5">
                  الأكثر طلباً
                </div>
              )}
              <CardContent className={`p-6 flex flex-col h-full ${plan.popular ? "pt-10" : ""}`}>
                <div className="space-y-4 flex-1">
                  <div className="flex items-center gap-2">
                    {plan.popular ? (
                      <Crown className="w-5 h-5 text-[#2863c3]" />
                    ) : plan.id === "ENTERPRISE" ? (
                      <Zap className="w-5 h-5 text-[#2863c3]" />
                    ) : null}
                    <h3 className="text-lg font-bold">{plan.name}</h3>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-black">{plan.price}</span>
                    <span className="text-sm text-muted-foreground">ر.س / {plan.period}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{plan.description}</p>

                  <div className="space-y-2.5 pt-2">
                    {plan.features.map((f) => (
                      <div key={f} className="flex items-start gap-2 text-sm">
                        <Check className="w-4 h-4 text-green-600 mt-0.5 flex-shrink-0" />
                        <span>{f}</span>
                      </div>
                    ))}
                    {plan.notIncluded?.map((f) => (
                      <div key={f} className="flex items-start gap-2 text-sm text-muted-foreground/50">
                        <X className="w-4 h-4 mt-0.5 flex-shrink-0" />
                        <span className="line-through">{f}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6">
                  {plan.id === "FREE" ? (
                    <Button variant="outline" className="w-full" disabled>
                      الباقة الحالية
                    </Button>
                  ) : (
                    <Button
                      className={`w-full ${plan.popular ? "bg-[#2863c3] hover:bg-[#2863c3]/90" : ""}`}
                      onClick={() => handleSubscribe(plan.id)}
                      disabled={loading !== null}
                    >
                      {loading === plan.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        `اشترك — ${plan.price} ر.س`
                      )}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="text-center text-xs text-muted-foreground space-y-1">
        <p>الدفع يتم عبر بوابة Telr الآمنة — يُقبل Visa, Mastercard, مدى, Apple Pay</p>
        <p>يمكنك إلغاء اشتراكك في أي وقت</p>
      </div>
    </div>
  )
}

export default function PricingPage() {
  return (
    <Suspense fallback={<div className="flex justify-center p-12"><Loader2 className="w-6 h-6 animate-spin" /></div>}>
      <PricingContent />
    </Suspense>
  )
}
