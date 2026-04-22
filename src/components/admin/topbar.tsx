"use client"

import { useSession, signOut } from "next-auth/react"
import { LogOut, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"

export function AdminTopbar() {
  const { data: session } = useSession()

  return (
    <header className="h-14 border-b border-border bg-background/80 backdrop-blur-sm flex items-center justify-between px-6 flex-shrink-0">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-foreground text-background px-2 py-0.5 rounded-full">
          <Shield className="w-3 h-3" />
          أدمن
        </span>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden sm:flex flex-col items-end">
          <span className="text-sm font-medium">{session?.user?.name ?? "مدير"}</span>
          <span className="text-[10px] text-muted-foreground">{session?.user?.email}</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="w-8 h-8 text-muted-foreground"
          onClick={() => signOut({ callbackUrl: "/" })}
          title="تسجيل الخروج"
        >
          <LogOut className="w-4 h-4" />
        </Button>
      </div>
    </header>
  )
}
