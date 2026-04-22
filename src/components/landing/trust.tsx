"use client"

import { motion } from "framer-motion"
import { Shield, Lock, Globe, Zap } from "lucide-react"

const trust = [
  { icon: Shield, value: "256-bit", label: "تشفير البيانات" },
  { icon: Lock, value: "١٠٠٪", label: "خصوصية تامة" },
  { icon: Globe, value: "2030", label: "مبني لرؤية" },
  { icon: Zap, value: "٦٠ ثانية", label: "نتائج في أقل من" },
]

export function TrustSection() {
  return (
    <section className="py-16 border-y-2 border-border">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
          {trust.map((item, i) => (
            <motion.div
              key={item.label}
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className="flex items-center gap-4"
            >
              <div className="w-11 h-11 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                <item.icon className="w-5 h-5 text-primary" strokeWidth={1.5} />
              </div>
              <div>
                <p className="font-bold text-base">{item.value}</p>
                <p className="text-xs text-muted-foreground">{item.label}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
