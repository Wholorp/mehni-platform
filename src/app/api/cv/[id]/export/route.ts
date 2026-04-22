/**
 * GET /api/cv/[id]/export
 * Exports a CV as a downloadable ATS-ready PDF using Puppeteer.
 *
 * Query params:
 *   ?tailoredId=<tailoredCVId>  — export a tailored version
 *   ?role=<targetRole>          — used for filename header
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { buildATSHtml, toFilename } from "@/lib/cv-template"
import type { ParsedCV, CVDoc } from "@/types"

export const runtime = "nodejs"
export const maxDuration = 60

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await params
  const { searchParams } = new URL(req.url)
  const tailoredId = searchParams.get("tailoredId")
  const role  = searchParams.get("role") ?? ""
  const debug = searchParams.get("debug") === "1"

  // ── Fetch CV ─────────────────────────────────────────────────────────────────
  const cv = await prisma.cV.findFirst({
    where: { id, userId: session.userId },
  })

  if (!cv) {
    return NextResponse.json({ error: "CV not found" }, { status: 404 })
  }

  let parsedContent: ParsedCV

  if (tailoredId) {
    const tailored = await prisma.tailoredCV.findFirst({
      where: { id: tailoredId, originalCvId: id },
    })
    if (!tailored) {
      return NextResponse.json({ error: "Tailored CV not found" }, { status: 404 })
    }
    const t = tailored.content as { summary?: string; experience?: ParsedCV["experience"]; skills?: string[] }
    const base = cv.parsedContent as unknown as ParsedCV
    parsedContent = {
      ...base,
      summary:    t.summary    ?? base.summary,
      experience: t.experience ?? base.experience,
      skills:     t.skills     ?? base.skills,
    }
  } else {
    if (!cv.parsedContent) {
      return NextResponse.json({ error: "CV has no content" }, { status: 400 })
    }
    parsedContent = cv.parsedContent as unknown as ParsedCV
  }

  // ── Build HTML ────────────────────────────────────────────────────────────────
  const doc = cv.parsedContent as unknown as CVDoc
  const html = buildATSHtml(parsedContent, {
    debug,
    design: doc.design,
    templateId: doc.templateId,
  })

  // ── Render PDF with Puppeteer ─────────────────────────────────────────────────
  let pdfBuffer: Buffer

  try {
    const puppeteer = await import("puppeteer")
    const browser = await puppeteer.default.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--font-render-hinting=none",
      ],
    })

    const page = await browser.newPage()
    // Use "load" so the inline Smart Layout script runs fully before PDF render
    await page.setContent(html, { waitUntil: "load" })

    const pdf = await page.pdf({
      format: "A4",
      printBackground: false,
      // Must match @page margin in cv-template.ts so every page (not just the
      // first) gets consistent top/bottom/side gutters. Smart Layout's usable-
      // height calculation (1039px) is derived from these exact values.
      margin: { top: "10mm", bottom: "12mm", left: "18mm", right: "18mm" },
      displayHeaderFooter: false,
      preferCSSPageSize: true,
    })

    await browser.close()
    pdfBuffer = Buffer.from(pdf)
  } catch (err) {
    const message = err instanceof Error ? err.message : "PDF generation failed"
    console.error("Puppeteer error:", message)
    return NextResponse.json({ error: message }, { status: 500 })
  }

  // ── Return PDF ────────────────────────────────────────────────────────────────
  const filename = toFilename(parsedContent.name ?? cv.title)

  return new NextResponse(pdfBuffer.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": pdfBuffer.length.toString(),
      "Cache-Control": "no-store",
    },
  })
}
