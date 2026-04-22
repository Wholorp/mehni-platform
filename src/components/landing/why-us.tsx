"use client"

import { motion } from "framer-motion"
import { Check, X } from "lucide-react"

const points = [
  "تحليل ATS فعلي بمعايير متعددة",
  "مخصص للسوق السعودي",
  "لا يخترع بيانات أو مهارات",
  "توصيات شهادات من قاعدة بيانات حقيقية",
  "تحليل LinkedIn بالسياق السعودي",
  "تحليل الفجوات المفصّل",
  "خطة تطوير 24 ساعة / 7 أيام / 30 يوم",
]

export function WhyUs() {
  return (
    <section className="py-28 bg-muted/50">
      <div className="max-w-5xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-16"
        >
          <h2 className="text-4xl sm:text-5xl font-black mb-4">لماذا مهني؟</h2>
          <p className="text-lg text-muted-foreground">
            ليس كل أداة AI تفهم السوق السعودي — نحن بنيناها من الأساس لتناسب واقعك
          </p>
        </motion.div>

        <div className="max-w-2xl mx-auto">
          {/* Header */}
          <div className="grid grid-cols-[1fr,80px,80px] gap-4 pb-4 border-b-2 border-border">
            <span className="text-sm font-bold">الميزة</span>
            <span className="text-sm font-bold text-primary text-center">مهني</span>
            <span className="text-sm font-bold text-muted-foreground text-center">غيرنا</span>
          </div>

          {points.map((point, i) => (
            <motion.div
              key={point}
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.04, duration: 0.3 }}
              className="grid grid-cols-[1fr,80px,80px] gap-4 py-4 border-b border-border/50 items-center"
            >
              <span className="text-sm">{point}</span>
              <div className="flex justify-center">
                <div className="w-7 h-7 rounded-full bg-emerald-600/10 flex items-center justify-center">
                  <Check className="w-4 h-4 text-emerald-600" />
                </div>
              </div>
              <div className="flex justify-center">
                <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center">
                  <X className="w-3.5 h-3.5 text-muted-foreground/50" />
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
