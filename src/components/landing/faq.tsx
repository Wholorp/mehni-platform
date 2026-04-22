"use client"

import { motion } from "framer-motion"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

const faqs = [
  {
    q: "هل يخترع الذكاء الاصطناعي مهارات أو خبرات في سيرتي الذاتية؟",
    a: "لا، بشكل قاطع. مهني يعيد صياغة وتحسين المحتوى الموجود فعلاً في سيرتك الذاتية فقط. لا يضيف خبرات أو مهارات أو شهادات غير موجودة. كل تحسين مبني على بياناتك الحقيقية.",
  },
  {
    q: "كيف يختلف تحليل مهني عن أدوات CV أخرى؟",
    a: "نستخدم 7 معايير تقييم شاملة تشمل ملاءمة السوق السعودي بشكل خاص، إضافة إلى قاعدة بيانات شهادات محلية. أدواتنا لا تعطيك درجة عشوائية — كل درجة مبنية على معايير واضحة ومحددة.",
  },
  {
    q: "هل بيانات سيرتي الذاتية آمنة؟",
    a: "نعم. ملفاتك مشفرة ومخزنة بشكل آمن. لا نشارك بياناتك مع أي طرف ثالث. يمكنك حذف حسابك وجميع بياناتك في أي وقت.",
  },
  {
    q: "هل يدعم النظام اللغة العربية؟",
    a: "نعم. المنصة مبنية للغة العربية أولاً مع دعم كامل للغة الإنجليزية. يمكن تحليل السير الذاتية باللغتين وتوليد سير ذاتية محسّنة بكلتا اللغتين.",
  },
  {
    q: "هل يمكنني استخدام المنصة بدون الاشتراك المدفوع؟",
    a: "نعم، الباقة المجانية تتضمن تحليل سيرة ذاتية واحدة شهرياً وتحليل وظيفة واحدة. للاستفادة الكاملة من جميع الميزات، تحتاج إلى الباقة الاحترافية.",
  },
  {
    q: "كيف يتم حساب درجة التوظيف؟",
    a: "درجة التوظيف مركّبة من: درجة السيرة الذاتية (٣٥٪)، درجة LinkedIn (٢٥٪)، قوة ملف المهارات (٢٥٪)، والشهادات المهنية (١٥٪). كل عنصر محسوب بمعايير موضوعية وليس بتقدير عشوائي.",
  },
]

export function FAQSection() {
  return (
    <section className="py-28 bg-muted/50">
      <div className="max-w-3xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
          className="text-center mb-16"
        >
          <h2 className="text-4xl sm:text-5xl font-black mb-4">أسئلة شائعة</h2>
          <p className="text-lg text-muted-foreground">كل ما تريد معرفته عن مهني</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
        >
          <Accordion className="space-y-0">
            {faqs.map((faq, i) => (
              <AccordionItem
                key={i}
                value={`faq-${i}`}
                className="border-b border-border last:border-0 px-0"
              >
                <AccordionTrigger className="text-right font-semibold hover:no-underline py-5 text-base cursor-pointer">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground leading-relaxed pb-5">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </motion.div>
      </div>
    </section>
  )
}
