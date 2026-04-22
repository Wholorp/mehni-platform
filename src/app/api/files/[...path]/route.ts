/**
 * GET /api/files/[bucket]/[userId]/[filename]
 * Serves uploaded files from local storage with auth protection.
 * Files are never publicly accessible — only to the owning user.
 */

import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "@/lib/auth-session"
import { prisma } from "@/lib/prisma"
import path from "node:path"
import fs from "node:fs/promises"

const STORAGE_ROOT = process.env.STORAGE_ROOT ?? path.join(process.cwd(), "storage")

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const session = await getServerSession(req)
  if (!session?.userId) {
    return new NextResponse("Unauthorized", { status: 401 })
  }

  const { path: segments } = await params
  // Expected: [bucket, userId, filename]
  if (segments.length < 3) {
    return new NextResponse("Not found", { status: 404 })
  }

  const [bucket, fileUserId, ...rest] = segments

  // Validate bucket name
  if (!["cvs", "exports"].includes(bucket)) {
    return new NextResponse("Not found", { status: 404 })
  }

  // Users can only access their own files
  const user = await prisma.user.findUnique({ where: { id: session.userId } })
  if (!user || fileUserId !== user.id) {
    return new NextResponse("Forbidden", { status: 403 })
  }

  // Resolve file path — prevent path traversal
  const resolvedRoot = path.resolve(STORAGE_ROOT, "uploads", bucket, fileUserId)
  const filePath = path.resolve(resolvedRoot, ...rest)
  if (!filePath.startsWith(resolvedRoot)) {
    return new NextResponse("Forbidden", { status: 403 })
  }

  const fileBuffer = await fs.readFile(filePath).catch(() => null)
  if (!fileBuffer) {
    return new NextResponse("Not found", { status: 404 })
  }

  const ext = path.extname(filePath).toLowerCase()
  const contentType =
    ext === ".pdf" ? "application/pdf" :
    ext === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" :
    "application/octet-stream"

  return new NextResponse(fileBuffer, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${rest.at(-1)}"`,
      "Cache-Control": "private, max-age=3600",
    },
  })
}
