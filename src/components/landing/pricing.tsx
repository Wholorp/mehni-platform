"use client"

import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import Link from "next/link"

const plans = [
  {
    name: "مجاني",
    price: "٠",
    period: "دائماً",
    desc: "للمبتدئين في رحلة البحث الوظيفي",
    features: [
      "تحليل سيرة ذاتية واحدة شهرياً",
      "درجة الاستعداد الوظيفي",
      "تحليل وظيفة واحدة",
      "توصيات أساسية",
    ],
    cta: "ابدأ مجاناً",
    href: "/sign-up",
    primary: false,
  },
  {
    name: "احترافي",
    price: "٤٩",
    period: "شهرياً",
    desc: "للباحثين الجادين عن وظائف في السوق السعودي",
    features: [
      "سير ذاتية غير محدودة",
      "مطابقة غير محدودة مع الوظائف",
      "سير ذاتية مخصصة لكل وظيفة",
      "تحليل LinkedIn كامل",
      "توصيات شهادات مفصّلة",
      "خطة تطوير مخصصة",
      "متتبع وظائف متكامل",
      "تحضير للمقابلات",
    ],
    cta: "ابدأ الآن",
    href: "/sign-up?plan=pro",
    primary: true,
    badge: "الأكثر شيوعاً",
  },
  {
    name: "مؤسسي",
    price: "٢٩٩",
    period: "شهرياً",
    desc: "للشركات والمؤسسات التعليمية",
    features: [
      "كل ما في الاحترافي",
      "حتى ٥٠ مستخدم",
      "لوحة تحكم للمديرين",
      "تقارير مخصصة",
      "API للتكامل",
      "دعم مخصص",
    ],
    cta: "تواصل معنا",
    href: "/contact",
    primary: false,
  },
]

export function PricingSection() {
  return (
    <section id="pricing" className="py-28">
      <div className="max-w-5xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-16"
        >
          <h2 className="text-4xl sm:text-5xl font-black mb-4">اختر باقتك</h2>
          <p className="text-lg text-muted-foreground">ابدأ مجاناً — لا يلزم إدخال بيانات الدفع</p>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-4">
          {plans.map((plan, i) => (
            <motion.div
              key={plan.name}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className={`relative rounded-2xl p-8 flex flex-col ${
                plan.primary
                  ? "bg-primary text-primary-foreground border-2 border-primary"
                  : "bg-card border-2 border-border"
              }`}
            >
              {plan.badge && (
                <span className="absolute -top-3 right-6 bg-emerald-600 text-white text-xs font-bold px-3 py-1 rounded-full">
                  {plan.badge}
                </span>
              )}

              <div className="mb-8">
                <p className="font-bold text-lg mb-3">{plan.name}</p>
                <div className="flex items-baseline gap-1">
                  <span className="text-5xl font-black">{plan.price}</span>
                  <span className={`text-sm ${plan.primary ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                    ر.س / {plan.period}
                  </span>
                </div>
                <p className={`text-sm mt-3 ${plan.primary ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                  {plan.desc}
                </p>
              </div>

              <ul className="space-y-3 mb-10 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-sm">
                    <Check className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                      plan.primary ? "text-emerald-300" : "text-emerald-600"
                    }`} />
                    {f}
                  </li>
                ))}
              </ul>

              <Link href={plan.href}>
                <Button
                  variant={plan.primary ? "secondary" : "outline"}
                  className={`w-full rounded-lg h-12 font-bold cursor-pointer ${
                    plan.primary ? "bg-white text-primary hover:bg-white/90" : ""
                  }`}
                  size="lg"
                >
                  {plan.cta}
                </Button>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
