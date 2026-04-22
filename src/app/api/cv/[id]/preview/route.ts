/**
 * GET /api/cv/[id]/preview
 *
 * Returns the platform-rendered HTML of a CV for use inside an <iframe>
 * in the editor's Preview tab. No Puppeteer, no PDF — just the same
 * template that export uses, so WYSIWYG with the real output.
 *
 * The editor can pass its unsaved state to get a live preview before save:
 *   POST body (optional) = { personal, sections, templateId?, design? }
 * GET path loads the persisted version.
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getServerSession } from "@/lib/auth-session"
import { buildATSHtml } from "@/lib/cv-template"
import { buildCVDoc, docToParsedCV } from "@/lib/cv-sections"
import type { CVDoc, CVPersonal, CVSection, DesignSettings, TemplateId, ParsedCV } from "@/types"

export const runtime = "nodejs"

async function loadCV(id: string, userId: string) {
  return prisma.cV.findFirst({ where: { id, userId } })
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const cv = await loadCV(id, session.userId)
  if (!cv) return NextResponse.json({ error: "CV not found" }, { status: 404 })

  const doc = cv.parsedContent as unknown as CVDoc
  const parsed = doc.sections ? docToParsedCV(doc) : (doc as unknown as ParsedCV)
  const html = buildATSHtml(parsed, { design: doc.design, templateId: doc.templateId })
  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })
}

// Live preview — editor POSTs current (unsaved) state.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const cv = await loadCV(id, session.userId)
  if (!cv) return NextResponse.json({ error: "CV not found" }, { status: 404 })

  let body: {
    personal?: CVPersonal
    sections?: CVSection[]
    templateId?: TemplateId
    design?: DesignSettings
  }
  try { body = await req.json() }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  if (!body.personal || !Array.isArray(body.sections)) {
    return NextResponse.json({ error: "Missing personal or sections" }, { status: 400 })
  }

  const doc = buildCVDoc(body.personal, body.sections, {
    templateId: body.templateId,
    design: body.design,
  })
  const html = buildATSHtml(doc, { design: doc.design, templateId: doc.templateId })
  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })
}
