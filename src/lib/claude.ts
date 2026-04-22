import Anthropic from "@anthropic-ai/sdk"

const DEFAULT_MODEL = "claude-haiku-4-5-20251001"
const DEFAULT_TIMEOUT_MS = 30_000

function getClient(timeout = DEFAULT_TIMEOUT_MS): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set")
  }
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout })
}

export async function generateStructured<T>(
  prompt: string,
  _schema?: Record<string, unknown>,
  model = DEFAULT_MODEL
): Promise<T> {
  const message = await getClient().messages.create({
    model,
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `${prompt}\n\nRespond with valid JSON only. No markdown, no explanation, just the JSON object.`,
      },
    ],
  })

  const text = message.content[0].type === "text" ? message.content[0].text : ""
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
  const jsonString = jsonMatch ? jsonMatch[1] : text.trim()
  return JSON.parse(jsonString) as T
}

export async function generateWithTool<T>(
  prompt: string,
  toolName: string,
  toolDescription: string,
  inputSchema: Record<string, unknown>,
  opts: { model?: string; maxTokens?: number; timeoutMs?: number } = {}
): Promise<T | null> {
  try {
    const message = await getClient(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS).messages.create({
      model: opts.model ?? DEFAULT_MODEL,
      max_tokens: opts.maxTokens ?? 2048,
      tools: [
        {
          name: toolName,
          description: toolDescription,
          input_schema: inputSchema as Anthropic.Tool.InputSchema,
        },
      ],
      tool_choice: { type: "tool", name: toolName },
      messages: [{ role: "user", content: prompt }],
    })

    const toolUse = message.content.find((b) => b.type === "tool_use")
    if (!toolUse || toolUse.type !== "tool_use") return null
    return toolUse.input as T
  } catch {
    return null
  }
}

export async function generateText(
  prompt: string,
  model = DEFAULT_MODEL,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<string> {
  const message = await getClient(timeoutMs).messages.create({
    model,
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  })

  return message.content[0].type === "text" ? message.content[0].text : ""
}
