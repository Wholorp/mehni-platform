"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { BarChart3, Users, ArrowRight, Shield, Settings, ChevronLeft } from "lucide-react"
import { motion } from "framer-motion"

const nav = [
  { href: "/admin",          label: "نظرة عامة",  icon: BarChart3 },
  { href: "/admin/users",    label: "المستخدمون", icon: Users },
  { href: "/admin/settings", label: "الإعدادات",   icon: Settings },
]

export function AdminSidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-56 flex-shrink-0 border-l border-border bg-sidebar flex flex-col">
      {/* Header */}
      <div className="h-14 flex items-center px-5 border-b border-border">
        <Link href="/admin" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-bl from-slate-700 to-slate-900 flex items-center justify-center shadow-sm">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold text-sm leading-tight">الإدارة</span>
            <span className="text-[10px] text-muted-foreground leading-tight">لوحة التحكم</span>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1">
        <p className="px-3 mb-2 text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider">
          القائمة
        </p>
        {nav.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/admin" && pathname.startsWith(item.href))
          return (
            <Link key={item.href} href={item.href}>
              <motion.div
                whileTap={{ scale: 0.98 }}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200",
                  isActive
                    ? "bg-foreground text-background font-medium shadow-sm"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                <div className={cn(
                  "w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0",
                  isActive ? "bg-white/15" : ""
                )}>
                  <item.icon className="w-4 h-4" />
                </div>
                <span className="flex-1">{item.label}</span>
                {isActive && <ChevronLeft className="w-3 h-3 opacity-70" />}
              </motion.div>
            </Link>
          )
        })}
      </nav>

      {/* Back to dashboard */}
      <div className="px-3 py-4 border-t border-border">
        <Link href="/dashboard">
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all">
            <ArrowRight className="w-4 h-4" />
            <span>العودة للوحة المستخدم</span>
          </div>
        </Link>
      </div>
    </aside>
  )
}
