"use client"

import { motion } from "framer-motion"
import { Upload, Cpu, Rocket } from "lucide-react"

const steps = [
  {
    number: "٠١",
    icon: Upload,
    title: "ارفع سيرتك الذاتية",
    desc: "ارفع ملف PDF أو DOCX. النظام يستخرج كل المعلومات تلقائياً بدون أي إدخال يدوي.",
  },
  {
    number: "٠٢",
    icon: Cpu,
    title: "التحليل الذكي",
    desc: "يحلل النظام سيرتك بـ 7 معايير ويقارنها مع الوظيفة المستهدفة ويحدد الفجوات الدقيقة.",
  },
  {
    number: "٠٣",
    icon: Rocket,
    title: "التحسين والنتائج",
    desc: "احصل على سيرة ذاتية محسّنة، خطة تطوير مخصصة، وتوصيات شهادات لترقية مسيرتك.",
  },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" className="py-28 bg-muted/50">
      <div className="max-w-6xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-20"
        >
          <h2 className="text-4xl sm:text-5xl font-black mb-4">كيف يعمل مهني</h2>
          <p className="text-lg text-muted-foreground">ثلاث خطوات فقط للحصول على نتائج حقيقية</p>
        </motion.div>

        <div className="grid lg:grid-cols-3 gap-8 lg:gap-6">
          {steps.map((step, i) => (
            <motion.div
              key={step.number}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: i * 0.1 }}
              className="relative text-center lg:text-start"
            >
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-primary/10 mb-6">
                <step.icon className="w-6 h-6 text-primary" strokeWidth={1.5} />
              </div>
              <div className="text-sm font-bold text-primary mb-2">{step.number}</div>
              <h3 className="text-xl font-bold mb-3">{step.title}</h3>
              <p className="text-muted-foreground leading-relaxed">{step.desc}</p>

              {/* Connector arrow — desktop only */}
              {i < 2 && (
                <div className="hidden lg:block absolute top-7 -left-3 text-border text-2xl select-none" aria-hidden>
                  ←
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
