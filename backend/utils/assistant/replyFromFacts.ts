import {
  chatCompletions,
  type GenaiModel,
} from '#src/utils/genai/chatCompletions'

type ReplyFromFactsOptions = {
  apiKey: string
  model: GenaiModel
  question: string
  facts: Record<string, unknown>
  fallback: string
  /** Advice coaching vs short lookup polish */
  style?: 'advice' | 'brief'
}

/** NL answer grounded only in server-computed facts (no ledger dump). */
export async function replyFromFacts(options: ReplyFromFactsOptions) {
  const style = options.style ?? 'brief'
  const isAdvice = style === 'advice'
  const text = await chatCompletions({
    apiKey: options.apiKey,
    model: options.model,
    temperature: isAdvice ? 0.35 : 0.2,
    top_p: 1,
    max_tokens: isAdvice ? 350 : 220,
    thinking: { type: 'disabled' },
    timeoutMs: 20000,
    messages: [
      {
        role: 'system',
        content: isAdvice
          ? [
              'You are a practical personal finance coach for MonLedger.',
              'Answer using only the provided facts. Do not invent numbers, categories, goals, or rates.',
              'Give concrete next steps: cite required monthly saving if present, and name the largest spending categories the user could trim.',
              'If the goal is already reached or the deadline passed, say so clearly and adjust advice.',
              'Keep the reply under 120 words. No bullet markdown headings—short paragraphs or a short numbered list is fine.',
            ].join(' ')
          : 'You are a concise personal finance assistant. Answer using only the provided facts. Do not invent numbers, categories, or goals. Keep the reply under 80 words.',
      },
      {
        role: 'user',
        content: [
          `Question: ${options.question}`,
          `Facts (JSON): ${JSON.stringify(options.facts)}`,
          isAdvice
            ? 'Write helpful saving advice grounded only in these facts.'
            : 'Write a short helpful answer.',
        ].join('\n'),
      },
    ],
  })
  if (text == null || text.trim().length === 0) {
    return options.fallback
  }
  return text.trim()
}
