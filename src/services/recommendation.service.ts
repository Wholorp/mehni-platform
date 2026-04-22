/**
 * RecommendationService — suggests certifications based on skill gaps
 * DB FIRST: queries Certification table by skills + targetRoles
 * AI FALLBACK: only if DB returns 0 results — stores result to avoid repeat calls
 */

import { prisma } from "@/lib/prisma"
import { generateText } from "@/lib/claude"
import type { CertificationRecommendation } from "@/types"

export class RecommendationService {
  async recommend(
    missingSkills: string[],
    userRole?: string
  ): Promise<CertificationRecommendation[]> {
    if (missingSkills.length === 0) return []

    // 1. DB query first
    const fromDB = await this.queryDatabase(missingSkills, userRole)
    if (fromDB.length > 0) return fromDB

    // 2. AI fallback — only if DB empty
    return this.generateFromAI(missingSkills, userRole)
  }

  private async queryDatabase(
    skills: string[],
    userRole?: string
  ): Promise<CertificationRecommendation[]> {
    const skillsLower = skills.map((s) => s.toLowerCase())

    // Try skills + role match first
    let certs = await prisma.certification.findMany({
      where: {
        skills: { hasSome: skillsLower },
        ...(userRole ? { targetRoles: { hasSome: [userRole] } } : {}),
      },
      orderBy: { saudiRelevance: "desc" },
      take: 8,
    })

    // Widen to skills-only if role filter returned nothing
    if (certs.length === 0) {
      certs = await prisma.certification.findMany({
        where: { skills: { hasSome: skillsLower } },
        orderBy: { saudiRelevance: "desc" },
        take: 8,
      })
    }

    return certs.map((cert) => {
      const matched = cert.skills.filter((s) => skillsLower.includes(s))
      return {
        id: cert.id,
        name: cert.name,
        nameAr: cert.nameAr ?? undefined,
        provider: cert.provider,
        url: cert.url ?? undefined,
        why: matched.length > 0
          ? `تغطي: ${matched.join("، ")}${userRole ? ` — مناسبة لدور ${userRole}` : ""}`
          : `شهادة معتمدة في مجال ${cert.field} ذات صلة بدورك المهني`,
        impact: Math.min(15, matched.length * 3 + Math.round(cert.saudiRelevance / 2)),
        priority:
          cert.saudiRelevance >= 9 ? "urgent"
          : cert.saudiRelevance >= 7 ? "high"
          : cert.saudiRelevance >= 5 ? "medium"
          : "low",
        skills: cert.skills,
        level: cert.level,
        saudiRelevance: cert.saudiRelevance,
      }
    })
  }

  private async generateFromAI(
    skills: string[],
    userRole?: string
  ): Promise<CertificationRecommendation[]> {
    const prompt = `
You are a career advisor specializing in the Saudi Arabian job market.
Recommend REAL, VERIFIED certifications for someone who needs to develop these skills:
${skills.join(", ")}
${userRole ? `Target Role: ${userRole}` : ""}

Focus on:
- Globally recognized certifications (AWS, Google, Microsoft, PMI, etc.)
- Certifications valued in Saudi Arabia and the Gulf region
- Vision 2030 relevant programs

Return a JSON array (max 5 items):
[
  {
    "name": "exact certification name",
    "nameAr": "Arabic name if applicable",
    "provider": "issuing organization",
    "field": "IT|Marketing|HR|Accounting|Finance|MGMT|ProjectManagement|Hospitality|Other",
    "level": "beginner|intermediate|advanced|professional",
    "skills": ["skill1", "skill2"],
    "targetRoles": ["role1", "role2"],
    "url": "official certification page URL or null",
    "saudiRelevance": 1-10
  }
]

IMPORTANT: Only list real, verifiable certifications.
`.trim()

    const responseText = await generateText(prompt)
    const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
    const jsonString = jsonMatch ? jsonMatch[1] : responseText.trim()

    let aiCerts: Array<{
      name: string
      nameAr?: string
      provider: string
      field: string
      level?: string
      skills: string[]
      targetRoles?: string[]
      url?: string
      saudiRelevance: number
    }> = []

    try {
      aiCerts = JSON.parse(jsonString)
    } catch {
      return []
    }

    // Store AI results to avoid repeat calls
    await Promise.allSettled(
      aiCerts.map((cert) => {
        const id = `ai-${cert.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`
        return prisma.certification.upsert({
          where: { id },
          update: {},
          create: {
            id,
            name: cert.name,
            nameAr: cert.nameAr,
            provider: cert.provider,
            field: cert.field || "Other",
            level: cert.level || "intermediate",
            skills: (cert.skills ?? []).map((s) => s.toLowerCase()),
            targetRoles: cert.targetRoles ?? [],
            url: cert.url,
            saudiRelevance: cert.saudiRelevance ?? 5,
            isVerified: false,
          },
        })
      })
    )

    return aiCerts.map((cert, i) => ({
      id: `ai-${i}`,
      name: cert.name,
      nameAr: cert.nameAr,
      provider: cert.provider,
      url: cert.url,
      why: `تغطي: ${cert.skills.slice(0, 3).join("، ")} — مقترحة بناءً على ثغرات مهاراتك`,
      impact: Math.min(15, Math.round(cert.saudiRelevance / 2)),
      priority:
        cert.saudiRelevance >= 9 ? "urgent"
        : cert.saudiRelevance >= 7 ? "high"
        : "medium",
      skills: cert.skills,
      level: cert.level,
      saudiRelevance: cert.saudiRelevance ?? 5,
    }))
  }
}

export const recommendationService = new RecommendationService()
