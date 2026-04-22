import {
  GoogleGenerativeAI,
  GenerativeModel,
  SchemaType,
} from "@google/generative-ai"

let _genAI: GoogleGenerativeAI | null = null

function getGenAI(): GoogleGenerativeAI {
  if (!_genAI) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is not set")
    }
    _genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  }
  return _genAI
}

export function getGeminiModel(modelName = "gemini-2.0-flash"): GenerativeModel {
  return getGenAI().getGenerativeModel({ model: modelName })
}

// Generate structured JSON output from Gemini
export async function generateStructured<T>(
  prompt: string,
  schema: Record<string, unknown>,
  modelName = "gemini-2.0-flash"
): Promise<T> {
  const model = getGenAI().getGenerativeModel({
    model: modelName,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: schema as any,
    },
  })

  const result = await model.generateContent(prompt)
  const text = result.response.text()
  return JSON.parse(text) as T
}

// Simple text generation
export async function generateText(
  prompt: string,
  modelName = "gemini-2.0-flash"
): Promise<string> {
  const model = getGeminiModel(modelName)
  const result = await model.generateContent(prompt)
  return result.response.text()
}

export { SchemaType }
