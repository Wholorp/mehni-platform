"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"

export function FinalCTA() {
  return (
    <section className="py-28">
      <div className="max-w-6xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="rounded-2xl bg-primary px-8 sm:px-16 py-20 text-center text-primary-foreground"
        >
          <h2 className="text-4xl sm:text-5xl lg:text-6xl font-black leading-tight mb-6">
            ابدأ رحلتك المهنية
            <br />
            اليوم مجاناً
          </h2>
          <p className="text-lg text-primary-foreground/70 max-w-lg mx-auto mb-8">
            انضم لآلاف المحترفين السعوديين الذين حسّنوا مسيرتهم المهنية
          </p>
          <Link href="/sign-up">
            <Button
              size="lg"
              className="bg-white text-primary hover:bg-white/90 gap-2 text-base px-10 h-12 rounded-lg font-bold cursor-pointer"
            >
              ابدأ مجاناً
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <p className="text-sm text-primary-foreground/50 mt-6">
            لا يلزم بطاقة ائتمان · إعداد في دقيقة واحدة
          </p>
        </motion.div>
      </div>
    </section>
  )
}
