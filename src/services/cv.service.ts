/**
 * CvService — orchestrates CV upload, parsing, scoring, and CRUD
 */

import { prisma } from "@/lib/prisma"
import { uploadCV } from "@/lib/storage.local"
import { parsingService } from "./parsing.service"
import { scoringService } from "./scoring.service"
import type { CV } from "@prisma/client"
import type { ScoreHistoryEntry } from "@/types"

export class CvService {
  async uploadAndCreate(
    userId: string,
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string,
    title: string
  ): Promise<CV> {
    // Upload file to Supabase Storage
    const fileUrl = await uploadCV(fileBuffer, fileName, userId)

    // Create CV record with processing flag
    const cv = await prisma.cV.create({
      data: {
        userId,
        title,
        originalFileUrl: fileUrl,
        isProcessing: true,
        processingError: null,
      },
    })

    // Parse and score asynchronously
    this.processCV(cv.id, fileBuffer, mimeType).catch((err) => {
      console.error(`CV processing failed for ${cv.id}:`, err)
      const message = err instanceof Error ? err.message : "فشل تحليل السيرة الذاتية"
      const userMessage = message.includes("429") || message.includes("quota") || message.includes("Too Many Requests")
        ? "تجاوزت حد الاستخدام المجاني لـ Gemini API — يرجى تفعيل الفوترة أو الانتظار قبل إعادة المحاولة"
        : message.includes("Failed to parse") || message.includes("JSON")
        ? "تعذّر قراءة السيرة الذاتية — تأكد أن الملف PDF نصي وليس صورة"
        : "حدث خطأ أثناء التحليل — حاول مرة أخرى"
      prisma.cV.update({
        where: { id: cv.id },
        data: { isProcessing: false, processingError: userMessage },
      }).catch(console.error)
    })

    return cv
  }

  async processCV(
    cvId: string,
    fileBuffer: Buffer,
    mimeType: string
  ): Promise<void> {
    // Parse
    const parsed = await parsingService.parse(fileBuffer, mimeType)

    // Score
    const scores = await scoringService.score(parsed)

    // Get current CV for history
    const current = await prisma.cV.findUnique({ where: { id: cvId } })
    const history: ScoreHistoryEntry[] = current?.scoreHistory
      ? (current.scoreHistory as unknown as ScoreHistoryEntry[])
      : []

    if (current?.overallScore) {
      history.push({
        score: current.overallScore,
        date: current.updatedAt?.toISOString() ?? new Date().toISOString(),
        reason: "Previous version",
      })
    }

    const skillsFlat = Array.from(new Set(
      ((parsed as any)?.skills ?? [])
        .map((s: string) => (s ?? "").toString().toLowerCase().trim())
        .filter((s: string) => s.length > 0)
    )) as string[]

    await prisma.cV.update({
      where: { id: cvId },
      data: {
        parsedContent: parsed as object,
        skillsFlat,
        atsScore: scores.atsScore,
        structureScore: scores.structureScore,
        contentScore: scores.contentScore,
        keywordScore: scores.keywordScore,
        experienceScore: scores.experienceScore,
        saudiMarketScore: scores.saudiMarketScore,
        overallScore: scores.overallScore,
        scoreHistory: history as unknown as object[],
        issues: scores.issues as object[],
        fixes: scores.fixes as object[],
        isProcessing: false,
      },
    })
  }

  async getCVsByUser(userId: string): Promise<CV[]> {
    return prisma.cV.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
    })
  }

  async getCVById(cvId: string, userId: string): Promise<CV | null> {
    return prisma.cV.findFirst({
      where: { id: cvId, userId, deletedAt: null },
    })
  }

  async deleteCV(cvId: string, userId: string): Promise<void> {
    const cv = await prisma.cV.findFirst({ where: { id: cvId, userId, deletedAt: null } })
    if (!cv) throw new Error("CV not found")
    await prisma.cV.update({ where: { id: cvId }, data: { deletedAt: new Date() } })
  }

  async getScoreHistory(cvId: string, userId: string): Promise<ScoreHistoryEntry[]> {
    const cv = await prisma.cV.findFirst({
      where: { id: cvId, userId },
      select: { scoreHistory: true, overallScore: true, updatedAt: true },
    })
    if (!cv) return []
    const history = (cv.scoreHistory as unknown as ScoreHistoryEntry[]) ?? []
    if (cv.overallScore) {
      return [
        ...history,
        {
          score: cv.overallScore,
          date: cv.updatedAt.toISOString(),
          reason: "Latest version",
        },
      ]
    }
    return history
  }
}

export const cvService = new CvService()
