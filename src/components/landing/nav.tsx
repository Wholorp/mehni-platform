"use client"

import { useState } from "react"
import Link from "next/link"
import { motion, useScroll, useMotionValueEvent } from "framer-motion"
import { Button } from "@/components/ui/button"
import { useSession } from "next-auth/react"
import { Menu, X } from "lucide-react"

const links = [
  { label: "المميزات", href: "#features" },
  { label: "كيف يعمل", href: "#how-it-works" },
  { label: "الأسعار", href: "#pricing" },
]

export function LandingNav() {
  const [hidden, setHidden] = useState(false)
  const [atTop, setAtTop] = useState(true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const { data: session } = useSession()
  const isSignedIn = !!session
  const { scrollY } = useScroll()

  useMotionValueEvent(scrollY, "change", (latest) => {
    const prev = scrollY.getPrevious() ?? 0
    setHidden(latest > prev && latest > 80)
    setAtTop(latest < 20)
  })

  return (
    <>
      <motion.header
        variants={{ visible: { y: 0 }, hidden: { y: "-100%" } }}
        animate={hidden ? "hidden" : "visible"}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className={`fixed top-0 inset-x-0 z-50 transition-colors duration-200 ${
          atTop ? "bg-transparent" : "bg-background border-b border-border"
        }`}
      >
        <div className="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center">
            <img src="/logo.svg" alt="مهني" className="h-14 w-auto" />
          </Link>

          <nav className="hidden md:flex items-center gap-8">
            {links.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors duration-150 cursor-pointer"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            {!isSignedIn ? (
              <>
                <Link href="/sign-in" className="hidden sm:block">
                  <Button variant="ghost" size="sm" className="text-muted-foreground cursor-pointer">تسجيل الدخول</Button>
                </Link>
                <Link href="/sign-up">
                  <Button size="sm" className="rounded-lg px-5 cursor-pointer">ابدأ مجاناً</Button>
                </Link>
              </>
            ) : (
              <Link href="/dashboard">
                <Button size="sm" variant="outline" className="rounded-lg cursor-pointer">لوحة التحكم</Button>
              </Link>
            )}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              aria-label={mobileOpen ? "إغلاق القائمة" : "فتح القائمة"}
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="md:hidden border-t border-border bg-background px-6 py-4 space-y-3">
            {links.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="block text-sm text-muted-foreground hover:text-foreground py-2 cursor-pointer"
              >
                {item.label}
              </a>
            ))}
            {!isSignedIn && (
              <Link href="/sign-in" onClick={() => setMobileOpen(false)} className="block text-sm text-muted-foreground hover:text-foreground py-2">
                تسجيل الدخول
              </Link>
            )}
          </div>
        )}
      </motion.header>
    </>
  )
}
