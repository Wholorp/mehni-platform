"use client"

import { motion } from "framer-motion"
import { XCircle, CheckCircle2 } from "lucide-react"

const problems = [
  "سيرة ذاتية لا تجتاز فلاتر ATS",
  "تقدم لعشرات الوظائف بدون ردود",
  "لا تعرف ما الذي ينقصك مقارنة بالوظيفة",
  "ملف LinkedIn ضعيف لا يستقطب المسؤولين",
  "لا تعرف أي الشهادات تناسب السوق السعودي",
]

const solutions = [
  "سيرة ذاتية محسّنة بالكامل لأنظمة ATS",
  "مطابقة دقيقة بين سيرتك والوظيفة المستهدفة",
  "تحليل الفجوات مع خطة تطوير مخصصة",
  "تحليل وتحسين ملف LinkedIn للسوق السعودي",
  "توصيات شهادات مبنية على بيانات السوق الفعلية",
]

export function ProblemSolution() {
  return (
    <section className="py-24 bg-muted/30">
      <div className="max-w-7xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mb-16"
        >
          <h2 className="text-4xl font-black mb-4">
            هل تعاني من هذه المشكلات؟
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            معظم المتقدمين في السوق السعودي يواجهون نفس العقبات — مهني يحلها كلها.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-2 gap-8">
          {/* Problems */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="bg-red-50 dark:bg-red-950/20 rounded-2xl p-8 border border-red-100 dark:border-red-900/30"
          >
            <h3 className="text-lg font-bold text-red-700 dark:text-red-400 mb-6">
              قبل مهني
            </h3>
            <ul className="space-y-4">
              {problems.map((p) => (
                <li key={p} className="flex items-start gap-3">
                  <XCircle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                  <span className="text-foreground/80">{p}</span>
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Solutions */}
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="bg-green-50 dark:bg-green-950/20 rounded-2xl p-8 border border-green-100 dark:border-green-900/30"
          >
            <h3 className="text-lg font-bold text-green-700 dark:text-green-400 mb-6">
              بعد مهني
            </h3>
            <ul className="space-y-4">
              {solutions.map((s) => (
                <li key={s} className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500 mt-0.5 flex-shrink-0" />
                  <span className="text-foreground/80">{s}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
