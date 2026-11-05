import type { Response } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { AssistantPost } from '@monledger/shared/schema/index'
import { formatMoney } from '../../../frontend/lib/format.ts'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import {
  adviceFallback,
  buildAdviceFacts,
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

const help =
  'Ask about this month’s in and out, a category total, wallet balances, top spending categories, spend vs last month, or goal progress numbers. For how to reach a goal, switch to Advice mode.'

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
) {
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
          'You classify ledger number questions. Reply with JSON only. Do not include amounts.',
      },
      {
        role: 'user',
        content: [
          'intent is month_summary, category_total, goal_status, wallet_balances, top_categories, spend_vs_prior_month, or unknown.',
          'month is YYYY-MM when the question names a month, otherwise omit it.',
          'category is one of the category names when intent is category_total.',
          'goal is one of the goal names when intent is goal_status.',
          'Use unknown for how-to / advice / coaching questions.',
          `This month is ${month}.`,
          `Categories: ${categories.join(', ') || 'none'}.`,
          `Goals: ${goals.join(', ') || 'none'}.`,
          `Wallets: ${wallets.join(', ') || 'none'}.`,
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
    target: Math.round(Number(row.target) * 100) / 100,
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
    db.query('SELECT display_currency FROM users WHERE user_id = $1', [
      userId,
    ]),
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
      reply:
        'Pick a goal in Advice mode (or name one in your question) so I can coach toward it.',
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

  const fallback = adviceFallback(built.facts)
  const reply = await replyFromFacts({
    apiKey,
    model,
    question: req.body.question,
    facts: built.facts as unknown as Record<string, unknown>,
    fallback,
    style: 'advice',
  })
  const f = built.facts
  return res.json({
    reply,
    presentation: {
      kind: 'advice' as const,
      monthLabel: f.month,
      displayCurrency: f.displayCurrency,
      moneyIn: f.moneyIn,
      moneyOut: f.moneyOut,
      topCategories: f.topCategories.map((row) => ({
        name: row.name,
        amount: row.spent,
      })),
      spendVsPrior:
        f.spendVsPrior == null
          ? null
          : {
              priorLabel: f.spendVsPrior.priorMonth,
              currentOut: f.spendVsPrior.currentOut,
              priorOut: f.spendVsPrior.priorOut,
              delta: f.spendVsPrior.delta,
            },
      goal: f.goal,
    },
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
    db.query('SELECT display_currency FROM users WHERE user_id = $1', [
      userId,
    ]),
  ])

  const categories = categoryRows.rows.map((row) => String(row.name))
  const walletNames = walletRows.rows.map((row) => String(row.name))
  const displayCurrency =
    (displayRows.rows[0]?.display_currency as string | null) || 'HKD'

  let intent: Intent | null | undefined
  try {
    intent = await classify(
      apiKey,
      req.body.question,
      req.body.month,
      categories,
      goals.map((goal) => goal.name),
      walletNames,
    )
  } catch {
    intent = undefined
  }
  if (intent === undefined) {
    return res
      .status(StatusCode.ServiceUnavailable)
      .json({ reply: 'The assistant is unavailable.' })
  }
  if (intent == null || intent.intent === 'unknown') {
    return res.json({ reply: help })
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
    const named = categories.find(
      (name) => name.toLowerCase() === intent.category?.toLowerCase(),
    )
    if (named == null) {
      return res.json({ reply: 'That category is not in the ledger.' })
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

  const goal = matchGoal(goals, intent.goal)
  if (goal == null) {
    return res.json({ reply: 'That goal is not in the ledger.' })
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
