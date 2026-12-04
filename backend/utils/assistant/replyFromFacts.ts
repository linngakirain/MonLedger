import {
  chatCompletions,
  type GenaiModel,
} from '#src/utils/genai/chatCompletions'

type AdviceSectionFlags = {
  total: boolean
  month: boolean
  goal: boolean
  months: boolean
  vsPrior: boolean
}

type ChatHistoryTurn = {
  question: string
  reply: string
}

type ReplyFromFactsOptions = {
  apiKey: string
  model: GenaiModel
  question: string
  facts: Record<string, unknown>
  fallback: string
  chatHistory?: ChatHistoryTurn[]
}

type AdviceLlmResult = {
  reply: string
  sections: AdviceSectionFlags
}

const emptySections: AdviceSectionFlags = {
  total: false,
  month: false,
  goal: false,
  months: false,
  vsPrior: false,
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || value === 'true'
}

function parseSections(parsed: Record<string, unknown>): AdviceSectionFlags {
  return {
    total: flag(parsed.total),
    month: flag(parsed.month),
    goal: flag(parsed.goal),
    months: flag(parsed.months),
    vsPrior: flag(parsed.vsPrior),
  }
}

/** LLM writes reply + section flags; server fills {{paths}} from Facts. */
export async function replyFromFacts(
  options: ReplyFromFactsOptions,
): Promise<AdviceLlmResult> {
  const history = options.chatHistory ?? []
  const text = await chatCompletions({
    apiKey: options.apiKey,
    model: options.model,
    temperature: 0.3,
    top_p: 1,
    max_tokens: 320,
    thinking: { type: 'disabled' },
    timeoutMs: 20000,
    messages: [
      {
        role: 'system',
        content: [
          'MonLedger coach. Answer only the asked question using Facts.',
          'If chatHistory is present, treat it as prior turns in this follow-up thread; stay consistent but answer the latest Q.',
          'JSON: {"reply":"...", "total":bool, "month":bool, "goal":bool, "months":bool, "vsPrior":bool}.',
          'Plain text; no markdown. Cite Facts only via {{path}} (never raw names, days, HKD, or money digits).',
          'goal.reqMo = save/mo to hit the goal; goal.need = left to save; goal.likelyPct = chance of reaching it by the completion date. month.out = this month’s spend (not reqMo).',
          '“Need monthly?” → {{goal.reqMo}} (+ goal fields). Cuts/spend only if asked. Pair {{month.tb.N.cat}} with {{month.tb.N.net}}.',
          'Section bools: true only for UI blocks this answer uses.',
          'Ex: {"reply":"Need ~{{goal.reqMo}}/mo for {{goal.name}} ({{goal.need}} left, ~{{goal.daysLeft}} days).","goal":true,"total":false,"month":false,"months":false,"vsPrior":false}',
          'Ex: {"reply":"Cut {{month.tb.2.cat}} ({{month.tb.2.net}}).","month":true,"total":false,"goal":false,"months":false,"vsPrior":false}',
        ].join(' '),
      },
      {
        role: 'user',
        content: [
          ...(history.length > 0
            ? [`chatHistory: ${JSON.stringify(history)}`]
            : []),
          `Q: ${options.question}`,
          `Facts: ${JSON.stringify(options.facts)}`,
          'JSON only.',
        ].join('\n'),
      },
    ],
  })
  if (text == null || text.trim().length === 0) {
    return {
      reply: options.fallback,
      sections: emptySections,
    }
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1)) as Record<
        string,
        unknown
      >
      const sections = parseSections(parsed)
      if (typeof parsed.reply === 'string' && parsed.reply.trim().length > 0) {
        return {
          reply: parsed.reply.trim(),
          sections,
        }
      }
      return {
        reply: options.fallback,
        sections,
      }
    } catch {
      // fall through
    }
  }
  return {
    reply: text.trim(),
    sections: emptySections,
  }
}
