import { prisma } from "@/lib/prisma"
import { generateWithTool } from "@/lib/claude"
import { Prisma } from "@prisma/client"
import { logger } from "@/lib/logger"

export type Lang = "ar" | "en"
export type ExperienceLevel = "fresh" | "junior" | "mid" | "senior"
export type Mode = "PRACTICE" | "EXAM"
export type Stage = "HR_WARMUP" | "CV_BASED" | "ROLE_BASED" | "FOLLOW_UP" | "DONE"
export type QuestionKind =
  | "hr_warmup"
  | "five_year"
  | "cv_direct"
  | "cv_validation"
  | "cv_gap"
  | "role_scenario"
  | "follow_up"

export interface TurnFeedback {
  strengths: string[]
  weaknesses: string[]
  whyItMatters: string
  howToImprove: string[]
  improvedAnswer: string
  followUp: string | null
  flags: string[] // insufficient_evidence | cv_mismatch | generic | unrealistic | no_direction | off_topic
  fiveYearDims?: {
    careerDirection: number
    relevance: number
    realism: number
    growthThinking: number
    commitmentSignal: number
  }
}

export interface TurnScores {
  relevance: number
  clarity: number
  structure: number
  evidence: number
  communication: number
  problemSolving: number
  cvConsistency: number
}

const HR_WARMUP_QUESTIONS: Record<Lang, { kind: QuestionKind; q: string }[]> = {
  ar: [
    { kind: "hr_warmup", q: "عرّفنا بنفسك باختصار." },
    { kind: "hr_warmup", q: "ليش هذا الدور بالذات؟" },
    { kind: "hr_warmup", q: "ما هي نقاط قوتك؟" },
    { kind: "five_year", q: "وين تشوف نفسك بعد 5 سنوات؟" },
  ],
  en: [
    { kind: "hr_warmup", q: "Tell me about yourself." },
    { kind: "hr_warmup", q: "Why this role?" },
    { kind: "hr_warmup", q: "What are your strengths?" },
    { kind: "five_year", q: "Where do you see yourself in 5 years?" },
  ],
}

function cvSummary(cv: Record<string, unknown> | null): string {
  if (!cv) return "(no CV available)"
  try {
    const parsed = (cv as Record<string, unknown>).parsedContent ?? cv
    return JSON.stringify(parsed).slice(0, 4000)
  } catch {
    return "(unparseable CV)"
  }
}

function extractCvTerms(cv: Record<string, unknown> | null): Set<string> {
  const terms = new Set<string>()
  try {
    const p = (cv as Record<string, unknown>)?.parsedContent ?? cv
    if (!p) return terms
    const blob = JSON.stringify(p).toLowerCase()
    const words = blob.match(/[a-z][a-z0-9+#.\-]{1,}/g) ?? []
    for (const w of words) if (w.length >= 2) terms.add(w)
  } catch {}
  return terms
}

const COMMON_WORDS = new Set([
  "the","a","an","and","or","of","to","in","on","for","with","by","is","are",
  "was","were","be","been","being","have","has","had","do","does","did","but",
  "my","your","our","their","his","her","its","i","we","you","they","he","she",
  "this","that","these","those","as","at","from","into","over","under","up","out",
])

function detectSuspiciousTech(improvedAnswer: string, cvTerms: Set<string>): string[] {
  if (!improvedAnswer) return []
  const tokens = improvedAnswer.toLowerCase().match(/\b[a-z][a-z0-9+#.\-]{2,}\b/g) ?? []
  const suspicious: string[] = []
  for (const t of tokens) {
    if (COMMON_WORDS.has(t)) continue
    if (/^[a-z]+$/.test(t) && t.length < 4) continue
    if (!cvTerms.has(t) && /[0-9+#.\-]/.test(t)) suspicious.push(t)
  }
  return Array.from(new Set(suspicious)).slice(0, 10)
}

function langLabel(lang: Lang) {
  return lang === "ar" ? "Arabic" : "English"
}

async function generateCvBasedQuestion(
  lang: Lang,
  cv: Record<string, unknown> | null,
  targetRole: string | null,
  level: ExperienceLevel,
  priorQuestions: string[]
): Promise<{ kind: QuestionKind; q: string } | null> {
  const prompt = `You are a professional HR interviewer. Generate ONE CV-based interview question in ${langLabel(lang)} only.
Target role: ${targetRole || "(not specified)"}
Experience level: ${level}
CV: ${cvSummary(cv)}

Rules:
- Ask ONE question only, no preamble.
- Pick ONE of these kinds: "cv_direct" (ask about a skill/tool/project/internship from CV), "cv_validation" (probe a claim like leadership / communication / problem solving with a concrete example), "cv_gap" (ask how the candidate is improving where CV is weak).
- NEVER invent skills or experience not in the CV.
- For fresh graduates, do NOT ask advanced technical questions.
- Do not repeat these prior questions: ${JSON.stringify(priorQuestions).slice(0, 2000)}
- Output in ${langLabel(lang)} ONLY. Do not mix languages.`

  return generateWithTool<{ kind: QuestionKind; q: string }>(
    prompt,
    "emit_question",
    "Emit one interview question grounded in the CV.",
    {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["cv_direct", "cv_validation", "cv_gap"] },
        q: { type: "string" },
      },
      required: ["kind", "q"],
    }
  )
}

async function generateRoleQuestion(
  lang: Lang,
  cv: Record<string, unknown> | null,
  targetRole: string | null,
  level: ExperienceLevel,
  priorQuestions: string[]
): Promise<{ kind: QuestionKind; q: string } | null> {
  const prompt = `You are a professional HR interviewer. Generate ONE scenario-based role question in ${langLabel(lang)} only.
Target role: ${targetRole || "(general — infer from CV field of study)"}
Experience level: ${level}
CV: ${cvSummary(cv)}

Rules:
- Focus on thinking and decision-making, NOT memorized facts.
- Do NOT assume skills not in the CV.
- For fresh graduates, keep it conceptual, not advanced technical.
- Avoid repeating: ${JSON.stringify(priorQuestions).slice(0, 2000)}
- Output in ${langLabel(lang)} ONLY.`

  return generateWithTool<{ kind: QuestionKind; q: string }>(
    prompt,
    "emit_role_question",
    "Emit one scenario-based role question.",
    {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["role_scenario"] },
        q: { type: "string" },
      },
      required: ["kind", "q"],
    }
  )
}

async function generateFollowUp(
  lang: Lang,
  priorQuestion: string,
  answer: string
): Promise<string | null> {
  const prompt = `As an HR interviewer, write ONE adaptive follow-up question in ${langLabel(lang)} only.
Prior question: ${priorQuestion}
Candidate answer: ${answer}

Goal: probe deeper, challenge vague claims, or request a concrete example / metric.
Output the question only, no preamble. ${langLabel(lang)} only.`

  const res = await generateWithTool<{ q: string }>(
    prompt,
    "emit_follow_up",
    "Emit a single follow-up question.",
    { type: "object", properties: { q: { type: "string" } }, required: ["q"] }
  )
  return res?.q ?? null
}

export async function evaluateAnswer(opts: {
  lang: Lang
  kind: QuestionKind
  question: string
  answer: string
  cv: Record<string, unknown> | null
  targetRole: string | null
  level: ExperienceLevel
}): Promise<{ feedback: TurnFeedback; scores: TurnScores } | null> {
  const { lang, kind, question, answer, cv, targetRole, level } = opts
  const isFiveYear = kind === "five_year"

  const prompt = `You are a senior HR interviewer AND career coach. Evaluate the candidate's answer fairly and professionally.

OUTPUT LANGUAGE: ${langLabel(lang)} ONLY. Do not mix languages. All textual fields (strengths, weaknesses, whyItMatters, howToImprove, improvedAnswer, followUp) must be in ${langLabel(lang)}.

CORE PRINCIPLE: There is NO single correct answer. Do NOT mark right/wrong. Evaluate QUALITY.

Question kind: ${kind}
Question: ${question}
Candidate answer: ${answer || "(empty)"}
Target role: ${targetRole || "(not specified)"}
Experience level: ${level}
CV: ${cvSummary(cv)}

Scoring (1–5 each, integers): relevance, clarity, structure, evidence, communication, problemSolving, cvConsistency.

Flags — include any that apply: insufficient_evidence, cv_mismatch, generic, unrealistic, no_direction, off_topic.

${isFiveYear ? `SPECIAL: This is the "5-year vision" question. Additionally fill fiveYearDims (1–5 each):
- careerDirection: clarity of path
- relevance: link to role/field
- realism: achievability
- growthThinking: shows development plan
- commitmentSignal: seriousness about the field
Detect if answer is too generic ("I want to grow and succeed"), unrealistic ("CEO in 2 years"), unrelated, or lacks progression — set flags accordingly.` : ""}

NO HALLUCINATION (STRICT):
- Do not invent skills, tools, frameworks, projects, or companies not in the CV.
- The "improvedAnswer" MUST only use facts, skills, tools, companies, and experiences that appear in the CV above. If the CV lacks something, write a template placeholder like "[اذكر مثالاً من مشاريعك]" / "[mention one of your projects]" rather than fabricating.
- If the candidate claims skills absent from the CV, flag cv_mismatch.
- If the answer has no concrete evidence (no example / metric / project), flag insufficient_evidence.
- Never add a specific tech name (e.g. "Node.js", "Kafka", "AWS Lambda") unless that exact name is in the CV.

FEEDBACK contents:
- strengths (array, short bullets)
- weaknesses (array, short bullets)
- whyItMatters (1–2 sentences: what HR is assessing with this question)
- howToImprove (array, concrete actionable tips)
- improvedAnswer (a better version grounded in the candidate's ACTUAL CV — if CV lacks evidence, write a template the candidate could personalize, not fabricated facts)
- followUp (ONE adaptive follow-up question, or null)`

  const schema: Record<string, unknown> = {
    type: "object",
    properties: {
      scores: {
        type: "object",
        properties: {
          relevance: { type: "integer", minimum: 1, maximum: 5 },
          clarity: { type: "integer", minimum: 1, maximum: 5 },
          structure: { type: "integer", minimum: 1, maximum: 5 },
          evidence: { type: "integer", minimum: 1, maximum: 5 },
          communication: { type: "integer", minimum: 1, maximum: 5 },
          problemSolving: { type: "integer", minimum: 1, maximum: 5 },
          cvConsistency: { type: "integer", minimum: 1, maximum: 5 },
        },
        required: [
          "relevance", "clarity", "structure", "evidence",
          "communication", "problemSolving", "cvConsistency",
        ],
      },
      feedback: {
        type: "object",
        properties: {
          strengths: { type: "array", items: { type: "string" } },
          weaknesses: { type: "array", items: { type: "string" } },
          whyItMatters: { type: "string" },
          howToImprove: { type: "array", items: { type: "string" } },
          improvedAnswer: { type: "string" },
          followUp: { type: ["string", "null"] },
          flags: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "insufficient_evidence", "cv_mismatch", "generic",
                "unrealistic", "no_direction", "off_topic",
              ],
            },
          },
          ...(isFiveYear
            ? {
                fiveYearDims: {
                  type: "object",
                  properties: {
                    careerDirection: { type: "integer", minimum: 1, maximum: 5 },
                    relevance: { type: "integer", minimum: 1, maximum: 5 },
                    realism: { type: "integer", minimum: 1, maximum: 5 },
                    growthThinking: { type: "integer", minimum: 1, maximum: 5 },
                    commitmentSignal: { type: "integer", minimum: 1, maximum: 5 },
                  },
                  required: [
                    "careerDirection", "relevance", "realism",
                    "growthThinking", "commitmentSignal",
                  ],
                },
              }
            : {}),
        },
        required: [
          "strengths", "weaknesses", "whyItMatters",
          "howToImprove", "improvedAnswer", "followUp", "flags",
        ],
      },
    },
    required: ["scores", "feedback"],
  }

  const res = await generateWithTool<{ scores: TurnScores; feedback: TurnFeedback }>(
    prompt,
    "emit_evaluation",
    "Emit structured evaluation of the candidate answer.",
    schema,
    { maxTokens: 3000, timeoutMs: 30_000 }
  )
  if (!res) return null

  const cvTerms = extractCvTerms(cv)
  const suspicious = detectSuspiciousTech(res.feedback.improvedAnswer ?? "", cvTerms)
  if (suspicious.length > 0) {
    res.feedback.flags = Array.from(
      new Set([...(res.feedback.flags ?? []), "cv_mismatch"])
    )
  }
  return res
}

export const interviewService = {
  async start(opts: {
    userId: string
    lang: Lang
    targetRole?: string | null
    level: ExperienceLevel
    mode: Mode
    cvId?: string | null
  }) {
    const { userId, lang, targetRole, level, mode, cvId } = opts

    const cv = cvId
      ? await prisma.cV.findFirst({ where: { id: cvId, userId } })
      : await prisma.cV.findFirst({
          where: { userId, deletedAt: null },
          orderBy: { updatedAt: "desc" },
        })

    if (!cv || !cv.parsedContent) {
      throw new Error("CV_REQUIRED")
    }

    const interview = await prisma.interview.create({
      data: {
        userId,
        cvId: cv?.id ?? null,
        language: lang,
        targetRole: targetRole ?? null,
        experienceLevel: level,
        mode: mode,
        stage: "HR_WARMUP",
        cvSnapshot: (cv?.parsedContent ?? null) as Prisma.InputJsonValue,
      },
    })

    const first = HR_WARMUP_QUESTIONS[lang][0]
    const turn = await prisma.interviewTurn.create({
      data: {
        interviewId: interview.id,
        index: 0,
        stage: "HR_WARMUP",
        questionKind: first.kind,
        question: first.q,
      },
    })

    return { interview, turn }
  },

  async submitAnswer(opts: {
    userId: string
    interviewId: string
    turnId: string
    answer: string
  }) {
    const { userId, interviewId, turnId, answer } = opts
    const interview = await prisma.interview.findFirst({
      where: { id: interviewId, userId },
      include: { turns: { orderBy: { index: "asc" } } },
    })
    if (!interview) throw new Error("Interview not found")
    if (interview.status !== "ACTIVE") throw new Error("Interview not active")

    const currentTurn = interview.turns.find((t) => t.id === turnId)
    if (!currentTurn) throw new Error("Turn not found")

    const lang = interview.language as Lang
    const level = (interview.experienceLevel ?? "junior") as ExperienceLevel

    const evalRes = await evaluateAnswer({
      lang,
      kind: currentTurn.questionKind as QuestionKind,
      question: currentTurn.question,
      answer,
      cv: interview.cvSnapshot as Record<string, unknown> | null,
      targetRole: interview.targetRole,
      level,
    })

    await prisma.interviewTurn.update({
      where: { id: turnId },
      data: {
        answer,
        feedback: (evalRes?.feedback ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue,
        scores: (evalRes?.scores ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue,
      },
    })

    return this.planNext(interviewId)
  },

  async planNext(interviewId: string) {
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { index: "asc" } } },
    })
    if (!interview) throw new Error("Interview missing")

    const lang = interview.language as Lang
    const level = (interview.experienceLevel ?? "junior") as ExperienceLevel
    const nextIndex = interview.turns.length

    const stageCounts = {
      HR_WARMUP: interview.turns.filter((t) => t.stage === "HR_WARMUP").length,
      CV_BASED: interview.turns.filter((t) => t.stage === "CV_BASED").length,
      ROLE_BASED: interview.turns.filter((t) => t.stage === "ROLE_BASED").length,
      FOLLOW_UP: interview.turns.filter((t) => t.stage === "FOLLOW_UP").length,
    }

    const priorQuestions = interview.turns.map((t) => t.question)
    let nextStage: Stage = interview.stage as Stage
    let nextKind: QuestionKind = "hr_warmup"
    let nextQuestion: string | null = null

    const totalTarget = interview.mode === "EXAM" ? 10 : 8

    if (stageCounts.HR_WARMUP < HR_WARMUP_QUESTIONS[lang].length) {
      const q = HR_WARMUP_QUESTIONS[lang][stageCounts.HR_WARMUP]
      nextStage = "HR_WARMUP"
      nextKind = q.kind
      nextQuestion = q.q
    } else if (stageCounts.CV_BASED < 3) {
      try {
        const q = await generateCvBasedQuestion(
          lang, interview.cvSnapshot as Record<string, unknown>, interview.targetRole, level, priorQuestions
        )
        if (q) {
          nextStage = "CV_BASED"
          nextKind = q.kind
          nextQuestion = q.q
        }
      } catch (err) {
        logger.error("CV question generation failed", { interviewId, error: String(err) })
      }
    } else if (stageCounts.ROLE_BASED < 2) {
      try {
        const q = await generateRoleQuestion(
          lang, interview.cvSnapshot as Record<string, unknown>, interview.targetRole, level, priorQuestions
        )
        if (q) {
          nextStage = "ROLE_BASED"
          nextKind = q.kind
          nextQuestion = q.q
        }
      } catch (err) {
        logger.error("Role question generation failed", { interviewId, error: String(err) })
      }
    } else if (interview.turns.length < totalTarget) {
      const lastTurn = interview.turns[interview.turns.length - 1]
      const f = (lastTurn?.feedback as any)?.followUp as string | null | undefined
      const followUp = f || (lastTurn
        ? await generateFollowUp(lang, lastTurn.question, lastTurn.answer ?? "")
        : null)
      if (followUp) {
        nextStage = "FOLLOW_UP"
        nextKind = "follow_up"
        nextQuestion = followUp
      }
    }

    if (!nextQuestion) {
      const report = await this.buildFinalReport(interviewId)
      const finished = await prisma.$transaction(async (tx) => {
        const current = await tx.interview.findUnique({ where: { id: interviewId } })
        if (current?.status === "COMPLETED") return current
        return tx.interview.update({
          where: { id: interviewId },
          data: {
            stage: "DONE",
            status: "COMPLETED",
            finalReport: report as Prisma.InputJsonValue,
          },
          include: { turns: { orderBy: { index: "asc" } } },
        })
      })
      return { interview: finished, nextTurn: null, done: true }
    }

    const nextTurn = await prisma.interviewTurn.create({
      data: {
        interviewId,
        index: nextIndex,
        stage: nextStage,
        questionKind: nextKind,
        question: nextQuestion,
      },
    })

    await prisma.interview.update({
      where: { id: interviewId },
      data: { stage: nextStage },
    })

    const updated = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { index: "asc" } } },
    })

    return { interview: updated, nextTurn, done: false }
  },

  async buildFinalReport(interviewId: string) {
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      include: { turns: { orderBy: { index: "asc" } } },
    })
    if (!interview) throw new Error("Interview missing")

    const turns = interview.turns.filter((t) => t.scores != null && t.feedback != null)
    const clamp = (v: number) => Math.max(0, Math.min(100, v))
    const avg = (sel: (s: Record<string, number>) => number) => {
      const valid = turns.filter((t) => {
        try { return sel(t.scores as Record<string, number>) != null } catch { return false }
      })
      if (valid.length === 0) return 0
      const mean = valid.reduce((acc, t) => acc + sel(t.scores as Record<string, number>), 0) / valid.length
      return clamp(Math.round(mean * 20))
    }

    const communication = avg((s) => s.communication ?? 0)
    const problemSolving = avg((s) => s.problemSolving ?? 0)
    const clarity = avg((s) => s.clarity ?? 0)
    const evidence = avg((s) => s.evidence ?? 0)
    const cvAlignment = avg((s) => s.cvConsistency ?? 0)
    const relevance = avg((s) => s.relevance ?? 0)
    const readiness = Math.round(
      (communication + problemSolving + clarity + evidence + cvAlignment + relevance) / 6
    )
    const confidence = Math.round((communication + clarity) / 2)

    const allFlags = turns.flatMap((t) => ((t.feedback as any)?.flags ?? []) as string[])
    const flagCounts: Record<string, number> = {}
    allFlags.forEach((f) => (flagCounts[f] = (flagCounts[f] ?? 0) + 1))
    const repeatedMistakes = Object.entries(flagCounts)
      .filter(([, c]) => c >= 2)
      .map(([k]) => k)

    const strengthsAll = turns.flatMap(
      (t) => ((t.feedback as any)?.strengths ?? []) as string[]
    )
    const weaknessesAll = turns.flatMap(
      (t) => ((t.feedback as any)?.weaknesses ?? []) as string[]
    )

    const fiveYearTurn = turns.find((t) => t.questionKind === "five_year")
    const fiveYearDims = (fiveYearTurn?.feedback as any)?.fiveYearDims ?? null
    const fiveYearFlags = ((fiveYearTurn?.feedback as any)?.flags ?? []) as string[]

    const lang = interview.language as Lang
    let careerInsight: string
    if (!fiveYearTurn || !fiveYearDims) {
      careerInsight =
        lang === "ar"
          ? "لم تتم الإجابة على سؤال الخمس سنوات."
          : "The 5-year question was not answered."
    } else {
      const avgDim =
        (fiveYearDims.careerDirection +
          fiveYearDims.relevance +
          fiveYearDims.realism +
          fiveYearDims.growthThinking +
          fiveYearDims.commitmentSignal) /
        5
      if (lang === "ar") {
        careerInsight =
          avgDim >= 4
            ? "لديك رؤية مهنية واضحة ومتوافقة مع السيرة والمجال، وتظهر جدية في الالتزام."
            : avgDim >= 3
              ? "الرؤية موجودة لكن تحتاج تفاصيل أكثر (خطة مهارات، مراحل، ارتباط أقوى بالدور)."
              : "الرؤية ضعيفة أو عامة. العمل عليها يرفع فرص القبول كثيراً."
      } else {
        careerInsight =
          avgDim >= 4
            ? "You show a clear, realistic, and role-aligned career direction with strong commitment signals."
            : avgDim >= 3
              ? "Direction exists but needs more specifics (skill plan, milestones, tighter link to the role)."
              : "Your direction reads generic or unrealistic. Tightening it will materially improve outcomes."
      }
      if (fiveYearFlags.includes("generic") || fiveYearFlags.includes("no_direction")) {
        careerInsight +=
          lang === "ar"
            ? " (تم رصد عمومية أو غياب اتجاه واضح.)"
            : " (Generic or lack-of-direction patterns detected.)"
      }
      if (fiveYearFlags.includes("unrealistic")) {
        careerInsight +=
          lang === "ar" ? " (الخطة غير واقعية.)" : " (Plan appears unrealistic.)"
      }
    }

    return {
      scores: {
        interviewReadiness: readiness,
        communication,
        problemSolving,
        confidence,
        cvAlignment,
      },
      insights: {
        strengths: strengthsAll.slice(0, 10),
        weaknesses: weaknessesAll.slice(0, 10),
        repeatedMistakes,
      },
      careerDirectionInsight: {
        summary: careerInsight,
        dims: fiveYearDims,
        flags: fiveYearFlags,
      },
    }
  },

  async retryTurn(opts: { userId: string; interviewId: string; turnId: string }) {
    const { userId, interviewId, turnId } = opts
    const interview = await prisma.interview.findFirst({
      where: { id: interviewId, userId },
      include: { turns: { orderBy: { index: "asc" } } },
    })
    if (!interview) throw new Error("Interview not found")
    if (interview.mode === "EXAM") throw new Error("Retry disabled in exam mode")
    const target = interview.turns.find((t) => t.id === turnId)
    if (!target) throw new Error("Turn not found")

    // Cascade: clear this turn's state AND delete all subsequent turns
    await prisma.$transaction([
      prisma.interviewTurn.deleteMany({
        where: { interviewId, index: { gt: target.index } },
      }),
      prisma.interviewTurn.update({
        where: { id: turnId },
        data: {
          answer: null,
          feedback: Prisma.JsonNull,
          scores: Prisma.JsonNull,
        },
      }),
      prisma.interview.update({
        where: { id: interviewId },
        data: { stage: target.stage, status: "ACTIVE", finalReport: Prisma.JsonNull },
      }),
    ])
  },

  async get(userId: string, interviewId: string) {
    return prisma.interview.findFirst({
      where: { id: interviewId, userId },
      include: { turns: { orderBy: { index: "asc" } } },
    })
  },

  async list(userId: string) {
    return prisma.interview.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    })
  },
}
