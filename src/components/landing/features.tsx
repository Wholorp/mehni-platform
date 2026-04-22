"use client"

import { motion, type Variants } from "framer-motion"
import {
  FileText, Target, BarChart3, Link2, Award, FileCheck,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

const features: { icon: LucideIcon; title: string; desc: string; wide?: boolean }[] = [
  {
    icon: FileText,
    title: "تحليل السيرة الذاتية",
    desc: "تحليل عميق بـ 7 معايير — قابلية ATS، الهيكل، الكلمات المفتاحية، وملاءمة السوق السعودي",
    wide: true,
  },
  {
    icon: Target,
    title: "مطابقة الوظائف",
    desc: "مقارنة دقيقة بين سيرتك والوصف الوظيفي مع تصنيف كل فجوة وطريقة معالجتها",
  },
  {
    icon: FileCheck,
    title: "سيرة ذاتية مخصصة",
    desc: "توليد سيرة ذاتية محسّنة لكل وظيفة تستهدفها — دون اختراع أي بيانات",
  },
  {
    icon: Link2,
    title: "تحليل LinkedIn",
    desc: "تحليل ملفك على LinkedIn ومقترحات إعادة كتابة محسّنة للسوق السعودي",
    wide: true,
  },
  {
    icon: BarChart3,
    title: "درجة التوظيف",
    desc: "درجة توظيف شاملة تجمع تحليل السيرة وLinkedIn والمهارات والشهادات",
  },
  {
    icon: Award,
    title: "الشهادات الموصى بها",
    desc: "توصيات مبنية على قاعدة بيانات حقيقية للسوق السعودي — لا توليد عشوائي",
  },
]

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
}

const cardV: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: "easeOut" } },
}

export function FeaturesSection() {
  return (
    <section id="features" className="py-28">
      <div className="max-w-6xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-16"
        >
          <h2 className="text-4xl sm:text-5xl font-black mb-4">كل ما تحتاجه في مكان واحد</h2>
          <p className="text-lg text-muted-foreground max-w-xl mx-auto">
            منصة متكاملة تغطي كل جانب من جوانب البحث الوظيفي في السوق السعودي
          </p>
        </motion.div>

        <motion.div
          variants={container}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {features.map((f) => (
            <motion.div
              key={f.title}
              variants={cardV}
              className={`group rounded-xl border-2 border-transparent bg-muted/50 p-6 hover:border-primary/20 transition-colors duration-200 cursor-default ${
                f.wide ? "sm:col-span-2" : ""
              }`}
            >
              <f.icon className="w-6 h-6 text-primary mb-4" strokeWidth={1.5} />
              <h3 className="font-bold text-base mb-2">{f.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}
