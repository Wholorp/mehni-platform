import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { conferencesService } from "@/services/conferences.service"
import { getServerSession } from "@/lib/auth-session"
import type { ApiResponse, ParsedCV } from "@/types"

// GET /api/conferences?specialty=medicine   → list by specialty
// GET /api/conferences?relevant=true        → relevant to current user CV
// GET /api/conferences                      → all
export async function GET(req: NextRequest) {
  const specialty = req.nextUrl.searchParams.get("specialty")
  const relevant = req.nextUrl.searchParams.get("relevant")

  if (specialty) {
    const rows = await conferencesService.listBySpecialty(specialty)
    return NextResponse.json<ApiResponse<typeof rows>>({ data: rows })
  }

  if (relevant === "true") {
    const session = await getServerSession()
    if (!session) {
      return NextResponse.json<ApiResponse<null>>({ error: "Unauthorized" }, { status: 401 })
    }
    const cv = await prisma.cV.findFirst({
      where: { userId: session.userId, deletedAt: null, isProcessing: false },
      orderBy: { updatedAt: "desc" },
      select: { parsedContent: true },
    })
    const rows = await conferencesService.relevant(cv?.parsedContent as ParsedCV | null, 6)
    return NextResponse.json<ApiResponse<typeof rows>>({ data: rows })
  }

  const all = await conferencesService.listAll()
  return NextResponse.json<ApiResponse<typeof all>>({ data: all })
}
