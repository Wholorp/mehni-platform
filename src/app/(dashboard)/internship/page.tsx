"use client"

import { motion } from "framer-motion"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Sparkles, Lock, GraduationCap, Building2, MapPin, CheckCircle2, AlertTriangle, Briefcase } from "lucide-react"

export default function InternshipPage() {
  return (
    <div className="relative min-h-[80vh] p-6 md:p-8">
      <div
        className="space-y-6 select-none pointer-events-none"
        style={{ filter: "blur(8px)" }}
        aria-hidden="true"
      >
        <Card className="p-6 bg-gradient-to-bl from-primary/5 to-transparent border-primary/10">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-[#2863c3] flex items-center justify-center">
              <GraduationCap className="w-7 h-7 text-white" />
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold">التدريب التعاوني</h1>
              <p className="text-sm text-muted-foreground mt-1">
                فرص تدريب تعاوني مطابقة لتخصصك مع كبرى الشركات السعودية.
              </p>
            </div>
            <div className="text-end">
              <div className="text-3xl font-bold text-primary">128</div>
              <div className="text-[10px] text-muted-foreground">فرصة</div>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { icon: Building2, label: "شركات شريكة", value: "+85" },
            { icon: Briefcase, label: "قطاعات", value: "12" },
            { icon: MapPin, label: "مدن", value: "الرياض • جدة • الخبر" },
          ].map((s, i) => (
            <Card key={i} className="p-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <s.icon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <div className="text-xl font-bold">{s.value}</div>
                  <div className="text-xs text-muted-foreground">{s.label}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold">فرص موصى بها</h2>
          {[
            "متدرب تطوير برمجيات — أرامكو",
            "متدرب تسويق رقمي — stc",
            "متدرب محاسبة — الراجحي",
          ].map((s, i) => (
            <div key={i} className="flex items-start gap-2 text-sm">
              <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5" />
              <span>{s}</span>
            </div>
          ))}
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold">مطابقة تخصصك</h2>
          {[
            { label: "هندسة برمجيات", val: 92 },
            { label: "إدارة أعمال", val: 78 },
            { label: "تصميم", val: 55 },
          ].map((x, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>{x.label}</span>
                </div>
                <span className="font-semibold">{x.val}%</span>
              </div>
              <Progress value={x.val} className="h-1.5" />
            </div>
          ))}
        </Card>
      </div>

      <div className="absolute inset-0 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md"
        >
          <Card className="border-2 border-primary/20 bg-background/95 backdrop-blur-xl shadow-2xl">
            <CardContent className="flex flex-col items-center gap-5 py-10 text-center px-6">
              <div className="relative">
                <div className="absolute inset-0 animate-pulse rounded-2xl bg-primary/30 blur-2xl" />
                <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2863c3] text-white shadow-lg">
                  <Lock className="h-7 w-7" />
                </div>
              </div>

              <Badge variant="secondary" className="gap-1.5 bg-primary/10 text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                قريباً
              </Badge>

              <div className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight">التدريب التعاوني</h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  ميزة تحت التطوير — فرص تدريب تعاوني مع الشركات الرائدة في السوق السعودي، مطابقة لتخصصك ومهاراتك.
                </p>
              </div>

              <div className="text-xs text-muted-foreground pt-1">
                ترقّب الإطلاق خلال الأسابيع القادمة
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}
