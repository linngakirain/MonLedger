import { env } from '#src/env'

export const GENAI_MODELS = [
  'DeepSeek-V3.2',
  'DeepSeek-V4-Flash',
  'DeepSeek-V4-Pro',
] as const

export type GenaiModel = (typeof GENAI_MODELS)[number]

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type ChatCompletionsOptions = {
  apiKey: string
  model: GenaiModel
  messages: ChatMessage[]
  temperature?: number
  top_p?: number
  max_tokens?: number
  /** V4 only; keep disabled for JSON extraction */
  thinking?: { type: 'enabled' | 'disabled' }
  reasoning_effort?: 'none' | 'high' | 'max'
  timeoutMs?: number
}

export function isV4Model(model: GenaiModel) {
  return model === 'DeepSeek-V4-Flash' || model === 'DeepSeek-V4-Pro'
}

export async function chatCompletions(options: ChatCompletionsOptions) {
  const body: Record<string, unknown> = {
    model: options.model,
    messages: options.messages,
  }

  if (isV4Model(options.model)) {
    body.thinking = options.thinking ?? { type: 'disabled' }
    if (options.reasoning_effort != null) {
      body.reasoning_effort = options.reasoning_effort
    }
    // Cap completion size when callers pass max_tokens (router / fact replies).
    if (options.max_tokens != null) {
      body.max_tokens = options.max_tokens
    }
  } else {
    body.temperature = options.temperature ?? 0
    body.top_p = options.top_p ?? 1
    body.max_tokens = options.max_tokens ?? 2048
  }

  const response = await fetch(env.GENAI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // HKU Foundry Chat Completions expects api-key (not Ocp-Apim-Subscription-Key).
      'api-key': options.apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 20000),
  })
  if (!response.ok) {
    return null
  }
  const payload = (await response.json()) as {
    choices?: { message?: { content?: string | null } }[]
  }
  const content = payload.choices?.[0]?.message?.content
  if (content == null || content.trim().length === 0) {
    return null
  }
  return content.trim()
}
