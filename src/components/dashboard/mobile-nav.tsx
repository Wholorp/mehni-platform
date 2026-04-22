"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard, FileText, Briefcase, ExternalLink,
  BarChart3, Award, MessageCircle, Menu, X, GraduationCap, CalendarDays,
} from "lucide-react"
import { cn } from "@/lib/utils"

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
    label: "إضافي",
    items: [
      { href: "/certifications", label: "الشهادات", icon: Award },
      { href: "/conferences",    label: "المؤتمرات",  icon: CalendarDays, isNew: true },
    ],
  },
]

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const pathname = usePathname()

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden"
      return () => { document.body.style.overflow = "" }
    }
  }, [open])

  const drawer = (
    <div className="md:hidden fixed inset-0 z-[100]">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 right-0 w-72 bg-sidebar border-s border-border flex flex-col animate-in slide-in-from-right duration-200">
            <div className="h-14 flex items-center justify-between px-5 border-b border-border">
              <Link href="/dashboard" onClick={() => setOpen(false)} className="flex items-center">
                <img src="/logo.svg" alt="مهني" className="h-10 w-auto" />
              </Link>
              <button
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-muted transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 overflow-y-auto">
              {navGroups.map((group, gi) => (
                <div key={gi} className={cn("space-y-0.5", gi > 0 && "mt-5")}>
                  {group.label && (
                    <p className="px-3 mb-2 text-[11px] font-semibold text-muted-foreground/60 uppercase tracking-[0.08em] leading-none">
                      {group.label}
                    </p>
                  )}
                  {group.items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(item.href + "/")
                    return (
                      <Link
                        key={item.href} href={item.href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "flex items-center gap-3 px-3 h-11 rounded-lg text-sm leading-none transition-all",
                          active
                            ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                            : "font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent"
                        )}
                      >
                        <div className={cn(
                          "w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0",
                          active ? "bg-white/20" : ""
                        )}>
                          <item.icon className="w-4 h-4" />
                        </div>
                        <span className="flex-1">{item.label}</span>
                        {item.soon && (
                          <span className={cn(
                            "text-[10px] font-semibold leading-none px-1.5 py-1 rounded-md",
                            active ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                          )}>قريباً</span>
                        )}
                        {item.isNew && (
                          <span className={cn(
                            "text-[10px] font-semibold leading-none px-1.5 py-1 rounded-md",
                            active ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                          )}>جديد</span>
                        )}
                      </Link>
                    )
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </div>
  )

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="القائمة"
        className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center hover:bg-muted transition"
      >
        <Menu className="w-5 h-5" />
      </button>
      {mounted && open && createPortal(drawer, document.body)}
    </>
  )
}
