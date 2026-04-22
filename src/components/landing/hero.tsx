"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { motion, type Variants } from "framer-motion"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"

function AnimatedScore({ target }: { target: number }) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let frame = 0
    const total = 80
    const step = () => {
      frame++
      setCount(Math.round((frame / total) * target))
      if (frame < total) requestAnimationFrame(step)
    }
    const timeout = setTimeout(() => requestAnimationFrame(step), 800)
    return () => clearTimeout(timeout)
  }, [target])

  return (
    <div className="relative w-24 h-24">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="6"
          className="text-border" />
        <circle
          cx="50" cy="50" r="42" fill="none"
          stroke="oklch(0.60 0.17 155)" strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="264"
          strokeDashoffset={264 - (count / 100) * 264}
          style={{ transition: "stroke-dashoffset 0.05s linear" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold tabular-nums">{count}</span>
        <span className="text-[10px] text-muted-foreground">/100</span>
      </div>
    </div>
  )
}

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.1 } },
}

const item: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" } },
}

export function HeroSection() {
  return (
    <section className="relative min-h-[100dvh] flex items-center pt-16 overflow-hidden">
      <div className="max-w-6xl mx-auto px-6 py-20 w-full">
        <div className="grid lg:grid-cols-2 gap-16 lg:gap-20 items-center">
          {/* Text */}
          <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            className="space-y-7"
          >
            <motion.div variants={item}>
              <span className="inline-block text-sm font-medium text-primary bg-primary/10 px-4 py-1.5 rounded-full">
                منصة الذكاء المهني الأولى في المملكة
              </span>
            </motion.div>

            <motion.h1 variants={item} className="text-4xl sm:text-5xl lg:text-6xl font-black leading-[1.15]">
              تائه في سوق العمل؟
              <br />
              <span className="text-primary">مهني ينقذك.</span>
            </motion.h1>

            <motion.p variants={item} className="text-lg text-muted-foreground leading-relaxed max-w-lg">
              نحلل سيرتك الذاتية، نطابقها مع الوظائف، ونبني لك خطة تطوير
              مخصصة للسوق السعودي — بالذكاء الاصطناعي.
            </motion.p>

            <motion.div variants={item} className="flex flex-wrap gap-3 pt-1">
              <Link href="/sign-up">
                <Button size="lg" className="gap-2 text-base px-8 h-12 rounded-lg font-bold cursor-pointer">
                  ابدأ مجاناً
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </Link>
              <a href="#how-it-works">
                <Button size="lg" variant="outline" className="text-base px-8 h-12 rounded-lg cursor-pointer">
                  شاهد كيف يعمل
                </Button>
              </a>
            </motion.div>

            <motion.div variants={item} className="flex items-center gap-8 pt-4">
              {[
                { value: "+١٬٠٠٠", label: "مستخدم نشط" },
                { value: "٩٤٪", label: "نسبة التحسن" },
                { value: "+٥٠", label: "شركة سعودية" },
              ].map((stat, i) => (
                <div key={stat.label}>
                  <div className="text-xl font-bold">{stat.value}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{stat.label}</div>
                </div>
              ))}
            </motion.div>
          </motion.div>

          {/* Score panel — flat, no shadow */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3, ease: "easeOut" }}
            className="relative hidden lg:block"
          >
            <div className="bg-card border-2 border-border rounded-2xl p-8">
              <div className="flex items-center gap-5 mb-7">
                <AnimatedScore target={78} />
                <div>
                  <p className="font-bold text-lg">درجة سيرتك</p>
                  <p className="text-sm text-muted-foreground">بعد التحسين بمهني</p>
                </div>
              </div>

              <div className="space-y-4">
                {[
                  { label: "قابلية القراءة ATS", score: 85 },
                  { label: "جودة المحتوى", score: 72 },
                  { label: "ملاءمة السوق السعودي", score: 90 },
                  { label: "الكلمات المفتاحية", score: 68 },
                ].map((row) => (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{row.label}</span>
                      <span className="font-semibold tabular-nums">{row.score}٪</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${row.score}%` }}
                        transition={{ duration: 1, delay: 0.8, ease: "easeOut" }}
                        className="h-full rounded-full bg-primary"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Floating improvement badge — flat */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 1.6, duration: 0.3 }}
              className="absolute -top-4 -left-4 bg-emerald-600 text-white text-sm font-bold px-4 py-2 rounded-lg"
            >
              +١٦ نقطة تحسّن
            </motion.div>

            {/* Floating recommendation — flat */}
            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 2, duration: 0.3 }}
              className="absolute -bottom-5 -right-5 bg-card border-2 border-border rounded-lg p-4 max-w-[200px]"
            >
              <p className="text-xs text-muted-foreground mb-1">توصية مهني</p>
              <p className="text-sm font-medium leading-snug">أضف شهادة PMP لزيادة فرصك ٣٥٪</p>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
