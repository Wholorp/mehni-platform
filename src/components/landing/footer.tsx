import Link from "next/link"

export function LandingFooter() {
  return (
    <footer className="border-t-2 border-border py-10">
      <div className="max-w-6xl mx-auto px-6">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center">
            <img src="/logo.svg" alt="مهني" className="h-10 w-auto" />
          </div>

          <nav className="flex items-center gap-8 text-sm text-muted-foreground">
            <Link href="/privacy" className="hover:text-foreground transition-colors duration-150 cursor-pointer">الخصوصية</Link>
            <Link href="/terms" className="hover:text-foreground transition-colors duration-150 cursor-pointer">الشروط</Link>
            <Link href="/contact" className="hover:text-foreground transition-colors duration-150 cursor-pointer">تواصل معنا</Link>
          </nav>

          <p className="text-sm text-muted-foreground">
            © {new Date().getFullYear()} مهني · صُنع في السعودية
          </p>
        </div>
      </div>
    </footer>
  )
}
