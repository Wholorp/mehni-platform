/**
 * Rescore all CVs with the current scoring engine.
 * Run on server: npx tsx scripts/rescore-all.ts
 */
import { prisma } from "../src/lib/prisma"
import { scoringService } from "../src/services/scoring.service"
import type { ParsedCV } from "../src/types"

async function main() {
  const cvs = await prisma.cV.findMany({ where: { parsedContent: { not: undefined } } })
  for (const cv of cvs) {
    if (!cv.parsedContent) continue
    const parsed = cv.parsedContent as unknown as ParsedCV
    const s = await scoringService.score(parsed)
    await prisma.cV.update({
      where: { id: cv.id },
      data: {
        atsScore: s.atsScore,
        structureScore: s.structureScore,
        contentScore: s.contentScore,
        keywordScore: s.keywordScore,
        experienceScore: s.experienceScore,
        saudiMarketScore: s.saudiMarketScore,
        overallScore: s.overallScore,
        issues: s.issues as object[],
        fixes: s.fixes as object[],
      },
    })
    console.log(`${cv.title.padEnd(30)}  overall=${s.overallScore}  content=${s.contentScore}`)
  }
  await prisma.$disconnect()
}

main().catch((e) => { console.error(e); process.exit(1) })
