import type { Response } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { AssistantPost } from '@monledger/shared/schema/index'
import { formatMoney } from '../../../frontend/lib/format.ts'
import { roundMoney } from '../../../shared/ledger/money.ts'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import {
  buildAdviceFacts,
  factsForLlm,
  fillAdviceReply,
  inferGoalName,
  matchGoal,
  resolveAdviceGoal,
} from '#src/utils/assistant/advice'
import { replyFromFacts } from '#src/utils/assistant/replyFromFacts'
import {
  categoryTotal,
  goalStatusFacts,
  loadLinesSince,
  loadMonthLines,
  loadMonthsLines,
  monthName,
  monthTotals,
  priorMonth,
  spendVsPriorFacts,
  topCategoryFacts,
  walletBalanceFacts,
  type GoalRow,
} from '#src/utils/assistant/tools'
import {
  chatCompletions,
  type GenaiModel,
} from '#src/utils/genai/chatCompletions'
import { getUserGenaiCredentials } from '#src/utils/genai/userGenai'

const numbersHelp =
  'I can answer number questions like: “In & out this month”, “Top categories”, “How much on Food?”, “Wallet balances”, or “Spend vs last month”. For how to cut spending or reach a goal, switch to Advice mode.'

const adviceSwitchHint =
  'That sounds like coaching. Switch to Advice mode (and pick a goal) for tips on what to cut and how much to save monthly. In Numbers mode try: “In & out this month” or “Top categories”.'

const adviceGoalMissing =
  'Pick a goal in Advice mode (or name one in your question) so I can coach toward it. Example: “Am I on track?” or “What should I cut?”'

function isCoachingQuestion(question: string) {
  return /\b(how to|should i|advice|coach|tip|recommend|help me save|cut spending|what should i cut)\b/i.test(
    question,
  )
}

function numbersUnknownReply(question: string) {
  if (isCoachingQuestion(question)) {
    return adviceSwitchHint
  }
  return numbersHelp
}

const IntentSchema = z.object({
  intent: z.enum([
    'month_summary',
    'category_total',
    'goal_status',
    'wallet_balances',
    'top_categories',
    'spend_vs_prior_month',
    'unknown',
  ]),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  category: z.string().trim().min(1).max(40).optional(),
  goal: z.string().trim().min(1).max(40).optional(),
})

type Intent = z.infer<typeof IntentSchema>

const ROUTER_MODEL: GenaiModel = 'DeepSeek-V4-Flash'

function readIntent(text: string) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) {
    return null
  }
  try {
    return IntentSchema.parse(JSON.parse(text.slice(start, end + 1)))
  } catch {
    return null
  }
}

async function classify(
  apiKey: string,
  question: string,
  month: string,
  categories: string[],
  goals: string[],
  wallets: string[],
  chatHistory?: { question: string; reply: string }[],
) {
  const history = chatHistory ?? []
  const text = await chatCompletions({
    apiKey,
    model: ROUTER_MODEL,
    temperature: 0,
    top_p: 1,
    max_tokens: 200,
    thinking: { type: 'disabled' },
    timeoutMs: 15000,
    messages: [
      {
        role: 'system',
        content:
          'You classify ledger number questions. Reply with JSON only. Do not include amounts. If chatHistory is present, use it only to resolve follow-up references in the latest Question.',
      },
      {
        role: 'user',
        content: [
          'Pick one intent: month_summary, category_total, goal_status, wallet_balances, top_categories, spend_vs_prior_month, or unknown.',
          'month is YYYY-MM when the question names a month, otherwise omit it.',
          'category is exactly one name from Categories when intent is category_total.',
          'goal is exactly one name from Goals when intent is goal_status.',
          'Routing rules:',
          '- month_summary: total in, total out, income vs expense, or overall spend for a month (no category breakdown).',
          '- top_categories: spending by category, breakdown, top categories, where money went.',
          '- category_total: spend/income for one named category from the list.',
          '- wallet_balances: wallet or account balances.',
          '- spend_vs_prior_month: compare this month to last month / prior month.',
          '- goal_status: progress numbers for a savings goal.',
          '- unknown: how-to, advice, coaching, or non-number questions.',
          'Examples:',
          '{"intent":"month_summary"} — "How much did I spend this month?" / "Income and expense in November"',
          '{"intent":"top_categories"} — "Spending by category" / "Top categories this month"',
          '{"intent":"category_total","category":"Food"} — "How much on Food?"',
          '{"intent":"wallet_balances"} — "What are my wallet balances?"',
          '{"intent":"spend_vs_prior_month"} — "Spend vs last month"',
          '{"intent":"goal_status","goal":"Emergency"} — "How is my Emergency goal doing?"',
          '{"intent":"unknown"} — "How can I cut spending?"',
          `This month is ${month}.`,
          `Categories: ${categories.join(', ') || 'none'}.`,
          `Goals: ${goals.join(', ') || 'none'}.`,
          `Wallets: ${wallets.join(', ') || 'none'}.`,
          ...(history.length > 0
            ? [`chatHistory: ${JSON.stringify(history)}`]
            : []),
          `Question: ${question}`,
        ].join('\n'),
      },
    ],
  })
  if (text == null) {
    return undefined
  }
  return readIntent(text)
}

function resolveCategoryFromQuestion(question: string, categories: string[]) {
  const lower = question.toLowerCase()
  let best: string | null = null
  for (const name of categories) {
    const needle = name.toLowerCase()
    if (!lower.includes(needle)) {
      continue
    }
    if (best == null || name.length > best.length) {
      best = name
    }
  }
  return best
}

function resolveGoalFromQuestion(question: string, goals: string[]) {
  const lower = question.toLowerCase()
  let best: string | null = null
  for (const name of goals) {
    const needle = name.toLowerCase()
    if (!lower.includes(needle)) {
      continue
    }
    if (best == null || name.length > best.length) {
      best = name
    }
  }
  return best
}

/** Deterministic intent when the LLM is weak or returns unknown/misroutes. */
function inferNumbersIntent(
  question: string,
  categories: string[],
  goals: string[],
): Intent | null {
  const q = question.toLowerCase()
  if (isCoachingQuestion(question)) {
    return { intent: 'unknown' }
  }
  if (/\b(wallet|wallets|balance|balances|account balance)\b/.test(q)) {
    return { intent: 'wallet_balances' }
  }
  if (
    /\b(vs last month|versus last month|compared to last|spend vs|spending vs|prior month|previous month|month over month|mom)\b/.test(
      q,
    )
  ) {
    return { intent: 'spend_vs_prior_month' }
  }
  if (
    /\b(top categor|breakdown|by categor|spending categor|where.*(money|spend)|categor(y|ies).*(spend|spent|breakdown))\b/.test(
      q,
    )
  ) {
    return { intent: 'top_categories' }
  }
  const category = resolveCategoryFromQuestion(question, categories)
  if (
    category != null &&
    /\b(how much|spend|spent|total|on|for|income)\b/.test(q)
  ) {
    return { intent: 'category_total', category }
  }
  const goal = resolveGoalFromQuestion(question, goals)
  if (goal != null && /\b(goal|progress|saved|saving|on track)\b/.test(q)) {
    return { intent: 'goal_status', goal }
  }
  if (
    /\b(income|expense|in and out|in & out|money in|money out|how much.*(spend|spent)|total spend|this month)\b/.test(
      q,
    )
  ) {
    return { intent: 'month_summary' }
  }
  return null
}

function mergeNumbersIntent(
  classified: Intent | null,
  inferred: Intent | null,
): Intent | null {
  if (inferred == null) {
    return classified
  }
  if (classified == null || classified.intent === 'unknown') {
    return inferred.intent === 'unknown' ? classified : inferred
  }
  // Correct obvious misroutes away from month_summary / unknown
  if (
    classified.intent === 'month_summary' &&
    (inferred.intent === 'top_categories' ||
      inferred.intent === 'category_total' ||
      inferred.intent === 'wallet_balances' ||
      inferred.intent === 'spend_vs_prior_month' ||
      inferred.intent === 'goal_status')
  ) {
    return {
      ...inferred,
      month: inferred.month ?? classified.month,
      category: inferred.category ?? classified.category,
      goal: inferred.goal ?? classified.goal,
    }
  }
  if (
    classified.intent === 'category_total' &&
    (classified.category == null || classified.category === '') &&
    inferred.intent === 'category_total' &&
    inferred.category != null
  ) {
    return { ...classified, category: inferred.category }
  }
  if (
    classified.intent === 'goal_status' &&
    (classified.goal == null || classified.goal === '') &&
    inferred.goal != null
  ) {
    return { ...classified, goal: inferred.goal }
  }
  return classified
}

function ratesUnavailable(res: Response) {
  return res
    .status(StatusCode.ServiceUnavailable)
    .json({ reply: 'Exchange rates are unavailable.' })
}

function goalStateText(facts: {
  reached: boolean
  deadlinePassed: boolean
  likelihood: number
}) {
  if (facts.reached) {
    return 'Reached.'
  }
  if (facts.deadlinePassed) {
    return 'Deadline passed.'
  }
  return `${Math.round(facts.likelihood * 100)}% likely.`
}

async function loadGoals(db: Pool, userId: number) {
  const goalRows = await db.query(
    `SELECT name, target, currency,
            to_char(completion, 'YYYY-MM-DD') AS completion,
            to_char(created_at AT TIME ZONE current_setting('TIMEZONE'), 'YYYY-MM-DD') AS created_at
     FROM goals WHERE user_id = $1 ORDER BY name`,
    [userId],
  )
  return goalRows.rows.map((row) => ({
    name: String(row.name),
    target: roundMoney(Number(row.target)),
    currency: (row.currency as string | null) ?? '',
    completion: (row.completion as string | null) ?? '',
    createdAt: String(row.created_at),
  })) satisfies GoalRow[]
}

async function askAdvice(
  req: ValidatedRequest<AssistantPost>,
  res: Response,
  apiKey: string,
  model: GenaiModel,
) {
  const userId = req.user!.userId
  const db = req.app.locals.db
  const [goals, displayRows] = await Promise.all([
    loadGoals(db, userId),
    db.query('SELECT display_currency FROM users WHERE user_id = $1', [userId]),
  ])
  const displayCurrency =
    (displayRows.rows[0]?.display_currency as string | null) || 'HKD'

  const resolved = await resolveAdviceGoal(
    apiKey,
    goals,
    req.body.goal,
    req.body.question,
  )
  if (!resolved.ok) {
    if (resolved.error === 'missing') {
      return res.json({ reply: 'That goal is not in the ledger.' })
    }
    if (resolved.error === 'incomplete') {
      return res.json({ reply: 'Add a currency and a completion date.' })
    }
    return res.json({
      reply: adviceGoalMissing,
    })
  }

  const built = await buildAdviceFacts(
    db,
    userId,
    req.body.month,
    req.body.today,
    displayCurrency,
    resolved.goal,
  )
  if (!built.ok) {
    return ratesUnavailable(res)
  }

  const llmFacts = factsForLlm(built.facts) as unknown as Record<
    string,
    unknown
  >
  const traced = await replyFromFacts({
    apiKey,
    model,
    question: req.body.question,
    facts: llmFacts,
    fallback: 'Could not form advice right now.',
    ...(req.body.chatHistory != null && req.body.chatHistory.length > 0
      ? { chatHistory: req.body.chatHistory }
      : {}),
  })
  const f = built.facts
  const filled = fillAdviceReply(traced.reply, f)
  const llmChose =
    traced.sections.total ||
    traced.sections.month ||
    traced.sections.goal ||
    traced.sections.months ||
    traced.sections.vsPrior
  const sections = llmChose ? traced.sections : filled.sections

  const presentation: Record<string, unknown> = {
    kind: 'advice' as const,
    monthLabel: f.month.label,
    displayCurrency: f.ccy,
  }
  if (sections.total) {
    presentation.total = f.total
    presentation.need = f.goal?.need ?? null
  }
  if (sections.month) {
    presentation.moneyIn = f.month.in
    presentation.moneyOut = f.month.out
    presentation.trialBalance = f.month.tb
  }
  if (sections.months && f.months.length > 0) {
    presentation.months = f.months
  }
  if (sections.vsPrior && f.vsPrior != null) {
    presentation.spendVsPrior = {
      priorLabel: f.vsPrior.priorLabel,
      currentOut: f.vsPrior.currentOut,
      priorOut: f.vsPrior.priorOut,
      delta: f.vsPrior.delta,
    }
  }
  if (sections.goal && f.goal != null) {
    presentation.goal = {
      name: f.goal.name,
      currency: f.goal.ccy,
      target: f.goal.target,
      saved: f.goal.saved,
      need: f.goal.need,
      reached: f.goal.reached,
      deadlinePassed: f.goal.overdue,
      likelihoodPercent: f.goal.likelyPct,
      requiredMonthly: f.goal.reqMo,
      daysLeft: f.goal.daysLeft,
    }
    presentation.need = f.goal.need
  }

  return res.json({
    reply: filled.reply,
    presentation,
  })
}

async function askNumbers(
  req: ValidatedRequest<AssistantPost>,
  res: Response,
  apiKey: string,
) {
  const userId = req.user!.userId
  const db = req.app.locals.db

  const [categoryRows, goals, walletRows, displayRows] = await Promise.all([
    db.query('SELECT name FROM categories WHERE user_id = $1 ORDER BY name', [
      userId,
    ]),
    loadGoals(db, userId),
    db.query('SELECT name FROM wallets WHERE user_id = $1 ORDER BY wallet_id', [
      userId,
    ]),
    db.query('SELECT display_currency FROM users WHERE user_id = $1', [userId]),
  ])

  const categories = categoryRows.rows.map((row) => String(row.name))
  const walletNames = walletRows.rows.map((row) => String(row.name))
  const displayCurrency =
    (displayRows.rows[0]?.display_currency as string | null) || 'HKD'

  const goalNames = goals.map((goal) => goal.name)
  const inferred = inferNumbersIntent(req.body.question, categories, goalNames)
  // Skip classify when heuristic already has a confident non-unknown intent.
  const heuristicConfident =
    inferred != null &&
    inferred.intent !== 'unknown' &&
    (inferred.intent !== 'category_total' || inferred.category != null) &&
    (inferred.intent !== 'goal_status' || inferred.goal != null)

  let intent: Intent | null
  if (heuristicConfident) {
    intent = inferred
  } else {
    let classified: Intent | null | undefined
    try {
      classified = await classify(
        apiKey,
        req.body.question,
        req.body.month,
        categories,
        goalNames,
        walletNames,
        req.body.chatHistory,
      )
    } catch {
      classified = undefined
    }
    if (classified === undefined && inferred == null) {
      return res
        .status(StatusCode.ServiceUnavailable)
        .json({ reply: 'The assistant is unavailable.' })
    }
    intent = mergeNumbersIntent(classified ?? null, inferred)
  }
  if (intent == null || intent.intent === 'unknown') {
    return res.json({ reply: numbersUnknownReply(req.body.question) })
  }

  const month = intent.month ?? req.body.month
  const monthKey = month.replace('-', '')

  if (intent.intent === 'month_summary') {
    const lines = await loadMonthLines(db, userId, monthKey)
    const totals = await monthTotals(lines, displayCurrency)
    if (totals == null) {
      return ratesUnavailable(res)
    }
    const label = monthName(month)
    return res.json({
      reply: `In ${label}: ${formatMoney(totals.moneyIn)} ${displayCurrency} in and ${formatMoney(totals.moneyOut)} ${displayCurrency} out.`,
      presentation: {
        kind: 'month_summary',
        moneyIn: totals.moneyIn,
        moneyOut: totals.moneyOut,
        currency: displayCurrency,
        monthLabel: label,
      },
    })
  }

  if (intent.intent === 'category_total') {
    const fromIntent = intent.category
    const named =
      categories.find(
        (name) => name.toLowerCase() === fromIntent?.toLowerCase(),
      ) ?? resolveCategoryFromQuestion(req.body.question, categories)
    if (named == null) {
      return res.json({
        reply:
          'That category is not in the ledger. Try “Top categories” or name one of your categories exactly.',
      })
    }
    const lines = await loadMonthLines(db, userId, monthKey, named)
    const total = await categoryTotal(lines, displayCurrency)
    if (total == null) {
      return ratesUnavailable(res)
    }
    const label = monthName(month)
    return res.json({
      reply: `${named} in ${label}: ${formatMoney(total)} ${displayCurrency}.`,
      presentation: {
        kind: 'category_total',
        category: named,
        amount: total,
        currency: displayCurrency,
        monthLabel: label,
      },
    })
  }

  if (intent.intent === 'wallet_balances') {
    const facts = await walletBalanceFacts(db, userId)
    if (facts == null) {
      return ratesUnavailable(res)
    }
    if (facts.wallets.length === 0) {
      return res.json({ reply: 'No wallets yet.' })
    }
    const parts = facts.wallets.map(
      (wallet) =>
        `${wallet.name}: ${formatMoney(wallet.balance)} ${wallet.currency}` +
        (wallet.currency === facts.displayCurrency
          ? ''
          : ` (${formatMoney(wallet.displayBalance ?? 0)} ${facts.displayCurrency})`),
    )
    return res.json({
      reply: `Balances: ${parts.join('; ')}.`,
      presentation: {
        kind: 'wallet_balances',
        displayCurrency: facts.displayCurrency,
        wallets: facts.wallets,
      },
    })
  }

  if (intent.intent === 'top_categories') {
    const lines = await loadMonthLines(db, userId, monthKey)
    const top = await topCategoryFacts(lines, displayCurrency)
    if (top == null) {
      return ratesUnavailable(res)
    }
    if (top.length === 0) {
      return res.json({
        reply: `No spending recorded in ${monthName(month)}.`,
      })
    }
    const label = monthName(month)
    const parts = top.map(
      (item) => `${item.name} ${formatMoney(item.spent)} ${displayCurrency}`,
    )
    return res.json({
      reply: `Top spending in ${label}: ${parts.join('; ')}.`,
      presentation: {
        kind: 'top_categories',
        currency: displayCurrency,
        monthLabel: label,
        rows: top.map((item) => ({ name: item.name, amount: item.spent })),
      },
    })
  }

  if (intent.intent === 'spend_vs_prior_month') {
    const previous = priorMonth(month)
    const previousKey = previous.replace('-', '')
    const lines = await loadMonthsLines(db, userId, [monthKey, previousKey])
    const currentLines = lines.filter((line) => line.ts.startsWith(monthKey))
    const priorLines = lines.filter((line) => line.ts.startsWith(previousKey))
    const compare = await spendVsPriorFacts(
      currentLines,
      priorLines,
      displayCurrency,
    )
    if (compare == null) {
      return ratesUnavailable(res)
    }
    const currentLabel = monthName(month)
    const priorLabel = monthName(previous)
    const direction =
      compare.delta > 0
        ? `${formatMoney(compare.delta)} ${displayCurrency} more`
        : compare.delta < 0
          ? `${formatMoney(-compare.delta)} ${displayCurrency} less`
          : 'the same'
    return res.json({
      reply: `${currentLabel} out ${formatMoney(compare.currentOut)} ${displayCurrency} vs ${priorLabel} ${formatMoney(compare.priorOut)} ${displayCurrency} (${direction}).`,
      presentation: {
        kind: 'spend_vs_prior',
        currency: displayCurrency,
        currentLabel,
        priorLabel,
        currentOut: compare.currentOut,
        priorOut: compare.priorOut,
        delta: compare.delta,
      },
    })
  }

  if (intent.intent !== 'goal_status') {
    return res.json({ reply: numbersUnknownReply(req.body.question) })
  }

  let goal = matchGoal(goals, intent.goal)
  if (goal == null) {
    const fromQuestion = resolveGoalFromQuestion(req.body.question, goalNames)
    goal = matchGoal(goals, fromQuestion ?? undefined)
  }
  if (goal == null) {
    try {
      const inferredName = await inferGoalName(
        apiKey,
        req.body.question,
        goalNames,
      )
      goal = matchGoal(goals, inferredName ?? undefined)
    } catch {
      goal = null
    }
  }
  if (goal == null) {
    return res.json({
      reply:
        'That goal is not in the ledger. Ask for a goal by name, or try “In & out this month” for spending totals.',
    })
  }
  if (goal.currency === '' || goal.completion === '') {
    return res.json({ reply: 'Add a currency and a completion date.' })
  }
  const lines = await loadLinesSince(
    db,
    userId,
    goal.createdAt.replaceAll('-', ''),
  )
  const facts = await goalStatusFacts(goal, lines, req.body.today)
  if (facts.error === 'incomplete') {
    return res.json({ reply: 'Add a currency and a completion date.' })
  }
  if (facts.error === 'rates') {
    return ratesUnavailable(res)
  }
  return res.json({
    reply: `${facts.goal}: saved ${formatMoney(facts.saved)} ${facts.currency} of ${formatMoney(facts.target)} ${facts.currency}. ${goalStateText(facts)}`,
    presentation: {
      kind: 'goal_status',
      goal: {
        name: facts.goal,
        currency: facts.currency,
        target: facts.target,
        saved: facts.saved,
        reached: facts.reached,
        deadlinePassed: facts.deadlinePassed,
        likelihoodPercent: Math.round(facts.likelihood * 100),
        requiredMonthly: facts.requiredMonthly,
        projected: facts.projected,
        daysLeft: facts.daysLeft,
      },
    },
  })
}

export async function askAssistant(
  req: ValidatedRequest<AssistantPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  const credentials = await getUserGenaiCredentials(
    req.app.locals.db,
    req.user.userId,
  )
  if (credentials == null) {
    return res.status(StatusCode.ServiceUnavailable).json({
      reply:
        'The assistant is not configured. Click your username to open user account settings and add an HKU API key.',
    })
  }

  if (req.body.mode === 'advice') {
    return askAdvice(req, res, credentials.apiKey, credentials.model)
  }
  return askNumbers(req, res, credentials.apiKey)
}
