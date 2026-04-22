"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard, FileText, Briefcase,
  ExternalLink, BarChart3, Award, ChevronLeft, MessageCircle,
  GraduationCap, CreditCard, CalendarDays,
} from "lucide-react"

interface NavItem {
  href: string
  label: string
  icon: typeof LayoutDashboard
  soon?: boolean
  isNew?: boolean
}

interface NavGroup {
  label?: string
  items: NavItem[]
}

const navGroups: NavGroup[] = [
  {
    items: [
      { href: "/dashboard", label: "الرئيسية",       icon: LayoutDashboard },
      { href: "/cv",        label: "السيرة الذاتية", icon: FileText },
    ],
  },
  {
    label: "تحسين",
    items: [
      { href: "/score",  label: "درجة التوظيف",    icon: BarChart3 },
      { href: "/tailor", label: "تخصيص للوظيفة",   icon: Briefcase },
    ],
  },
  {
    label: "الفرص",
    items: [
      { href: "/internship", label: "التدريب التعاوني", icon: GraduationCap, soon: true },
    ],
  },
  {
    label: "تطوير",
    items: [
      { href: "/linkedin",  label: "تحليل LinkedIn",  icon: ExternalLink,   soon: true },
      { href: "/interview", label: "مقابلة تدريبية",  icon: MessageCircle,  isNew: true },
    ],
  },
  {
    label: "الحساب",
    items: [
      { href: "/pricing", label: "الباقات", icon: CreditCard },
    ],
  },
  {
    label: "إضافي",
    items: [
      { href: "/certifications", label: "الشهادات", icon: Award },
      { href: "/conferences",    label: "المؤتمرات",  icon: CalendarDays, isNew: true },
    ],
  },
]

export function DashboardSidebar() {
  const pathname = usePathname()

  return (
    <aside className="hidden md:flex w-60 flex-shrink-0 border-l border-border bg-sidebar flex-col">
      {/* Logo */}
      <div className="h-16 flex items-center px-5 border-b border-border">
        <Link href="/dashboard" className="flex items-center">
          <img src="/logo.svg" alt="مهني" className="h-12 w-auto" />
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto">
        {navGroups.map((group, gi) => (
          <div key={gi} className={cn("space-y-0.5", gi > 0 && "mt-5")}>
            {group.label && (
              <p className="px-3 mb-2 text-[11px] font-semibold text-muted-foreground/60 uppercase tracking-[0.08em] leading-none">
                {group.label}
              </p>
            )}
            {group.items.map((navItem) => {
              const isActive = pathname === navItem.href || pathname.startsWith(navItem.href + "/")
              return (
                <Link key={navItem.href} href={navItem.href}>
                  <motion.div
                    whileTap={{ scale: 0.98 }}
                    className={cn(
                      "flex items-center gap-3 px-3 h-10 rounded-lg text-sm leading-none transition-all duration-200",
                      isActive
                        ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                        : "font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                    )}
                  >
                    <div className={cn(
                      "w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 transition-colors",
                      isActive ? "bg-white/20" : "bg-transparent"
                    )}>
                      <navItem.icon className="w-4 h-4" />
                    </div>
                    <span className="flex-1">{navItem.label}</span>
                    {navItem.soon && (
                      <span className={cn(
                        "text-[10px] font-semibold leading-none px-1.5 py-1 rounded-md",
                        isActive ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                      )}>
                        قريباً
                      </span>
                    )}
                    {navItem.isNew && (
                      <span className={cn(
                        "text-[10px] font-semibold leading-none px-1.5 py-1 rounded-md",
                        isActive ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                      )}>
                        جديد
                      </span>
                    )}
                    {isActive && !navItem.soon && !navItem.isNew && <ChevronLeft className="w-3.5 h-3.5 opacity-70" />}
                  </motion.div>
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 py-4 border-t border-border">
        <div className="rounded-lg bg-gradient-to-l from-primary/5 to-primary/5 p-3 text-center">
          <p className="text-[13px] font-semibold text-primary leading-tight">ترقية للاحترافي</p>
          <p className="text-[11px] text-muted-foreground leading-relaxed mt-1">احصل على ميزات إضافية</p>
        </div>
      </div>
    </aside>
  )
}
