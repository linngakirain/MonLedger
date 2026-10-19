import type { Response } from 'express'
import { z } from 'zod'
import type { AssistantPost } from '@monledger/shared/schema/index'
import { formatMoney } from '../../../frontend/lib/format.ts'
import { goalProgress } from '../../../shared/ledger/goalProgress.ts'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { env } from '#src/env'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { convertAmount } from './rates.ts'

const help =
  'Ask about this month’s in and out, a category total, or whether a goal is on track.'

const IntentSchema = z.object({
  intent: z.enum(['month_summary', 'category_total', 'goal_status', 'unknown']),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  category: z.string().trim().min(1).max(40).optional(),
  goal: z.string().trim().min(1).max(40).optional(),
})

type Line = {
  ts: string
  debit: number
  credit: number
  category: string
  currency: string
}

function monthName(month: string) {
  const year = Number(month.slice(0, 4))
  const part = Number(month.slice(5, 7))
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ]
  return `${names[part - 1] ?? month} ${year}`
}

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
  question: string,
  month: string,
  categories: string[],
  goals: string[],
) {
  const response = await fetch(env.GENAI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Ocp-Apim-Subscription-Key': env.GENAI_SUBSCRIPTION_KEY ?? '',
    },
    body: JSON.stringify({
      inferenceConfig: { maxTokens: 120, temperature: 0 },
      messages: [
        {
          role: 'user',
          content: [
            {
              text: [
                'Reply with JSON only. Do not include amounts.',
                'intent is month_summary, category_total, goal_status, or unknown.',
                'month is YYYY-MM when the question names a month, otherwise omit it.',
                'category is one of the category names when intent is category_total.',
                'goal is one of the goal names when intent is goal_status.',
                `This month is ${month}.`,
                `Categories: ${categories.join(', ') || 'none'}.`,
                `Goals: ${goals.join(', ') || 'none'}.`,
                `Question: ${question}`,
              ].join('\n'),
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    return undefined
  }
  const body = (await response.json()) as {
    output?: { message?: { content?: { text?: string }[] } }
  }
  const text = body.output?.message?.content
    ?.map((part) => part.text ?? '')
    .join('')
  if (text == null || text.length === 0) {
    return undefined
  }
  return readIntent(text)
}

export async function askAssistant(
  req: ValidatedRequest<AssistantPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  if (env.GENAI_SUBSCRIPTION_KEY == null) {
    return res
      .status(StatusCode.ServiceUnavailable)
      .json({ reply: 'The assistant is not configured.' })
  }

  const userId = req.user.userId
  const [categoryRows, goalRows, displayRows, lineRows] = await Promise.all([
    req.app.locals.db.query(
      'SELECT name FROM categories WHERE user_id = $1 ORDER BY name',
      [userId],
    ),
    req.app.locals.db.query(
      `SELECT name, target, currency,
              to_char(completion, 'YYYY-MM-DD') AS completion,
              to_char(created_at AT TIME ZONE current_setting('TIMEZONE'), 'YYYY-MM-DD') AS created_at
       FROM goals WHERE user_id = $1 ORDER BY name`,
      [userId],
    ),
    req.app.locals.db.query(
      'SELECT display_currency FROM users WHERE user_id = $1',
      [userId],
    ),
    req.app.locals.db.query(
      `SELECT to_char(t.ts, 'YYYYMMDDHH24MI') AS ts, t.debit, t.credit, t.category, w.currency
       FROM transactions t
       JOIN wallets w ON w.wallet_id = t.wallet_id
       WHERE t.user_id = $1`,
      [userId],
    ),
  ])

  const categories = categoryRows.rows.map((row) => String(row.name))
  const goals = goalRows.rows.map((row) => ({
    name: String(row.name),
    target: Math.round(Number(row.target) * 100) / 100,
    currency: (row.currency as string | null) ?? '',
    completion: (row.completion as string | null) ?? '',
    createdAt: String(row.created_at),
  }))
  const lines: Line[] = lineRows.rows.map((row) => ({
    ts: String(row.ts),
    debit: Math.round(Number(row.debit) * 100) / 100,
    credit: Math.round(Number(row.credit) * 100) / 100,
    category: String(row.category),
    currency: String(row.currency || 'HKD'),
  }))
  const displayCurrency =
    (displayRows.rows[0]?.display_currency as string | null) || 'HKD'

  let intent: z.infer<typeof IntentSchema> | null | undefined
  try {
    intent = await classify(
      req.body.question,
      req.body.month,
      categories,
      goals.map((goal) => goal.name),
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
    const totals = await monthTotals(lines, monthKey, displayCurrency)
    if (totals == null) {
      return res
        .status(StatusCode.ServiceUnavailable)
        .json({ reply: 'Exchange rates are unavailable.' })
    }
    return res.json({
      reply: `In ${monthName(month)}: ${formatMoney(totals.moneyIn)} ${displayCurrency} in and ${formatMoney(totals.moneyOut)} ${displayCurrency} out.`,
    })
  }

  if (intent.intent === 'category_total') {
    const named = categories.find(
      (name) => name.toLowerCase() === intent.category?.toLowerCase(),
    )
    if (named == null) {
      return res.json({ reply: 'That category is not in the ledger.' })
    }
    const total = await categoryTotal(lines, named, monthKey, displayCurrency)
    if (total == null) {
      return res
        .status(StatusCode.ServiceUnavailable)
        .json({ reply: 'Exchange rates are unavailable.' })
    }
    return res.json({
      reply: `${named} in ${monthName(month)}: ${formatMoney(total)} ${displayCurrency}.`,
    })
  }

  const goal = goals.find(
    (item) => item.name.toLowerCase() === intent.goal?.toLowerCase(),
  )
  if (goal == null) {
    return res.json({ reply: 'That goal is not in the ledger.' })
  }
  if (goal.currency === '' || goal.completion === '') {
    return res.json({ reply: 'Add a currency and a completion date.' })
  }
  const converted: { ts: string; debit: number; credit: number }[] = []
  for (const line of lines) {
    const amount = line.debit > 0 ? line.debit : -line.credit
    const value = await convertAmount(amount, line.currency, goal.currency)
    if (value == null) {
      return res
        .status(StatusCode.ServiceUnavailable)
        .json({ reply: 'Exchange rates are unavailable.' })
    }
    converted.push({
      ts: line.ts,
      debit: value > 0 ? value : 0,
      credit: value < 0 ? -value : 0,
    })
  }
  const progress = goalProgress(goal, converted, req.body.today)
  const state = progress.reached
    ? 'Reached.'
    : progress.deadlinePassed
      ? 'Deadline passed.'
      : `${Math.round(progress.likelihood * 100)}% likely.`
  return res.json({
    reply: `${goal.name}: saved ${formatMoney(progress.saved)} ${goal.currency} of ${formatMoney(goal.target)} ${goal.currency}. ${state}`,
  })
}

async function monthTotals(lines: Line[], monthKey: string, currency: string) {
  let moneyIn = 0
  let moneyOut = 0
  for (const line of lines) {
    if (!line.ts.startsWith(monthKey)) {
      continue
    }
    const amount = line.debit > 0 ? line.debit : -line.credit
    const value = await convertAmount(amount, line.currency, currency)
    if (value == null) {
      return null
    }
    if (value > 0) {
      moneyIn += value
    } else {
      moneyOut += -value
    }
  }
  return {
    moneyIn: Math.round(moneyIn * 100) / 100,
    moneyOut: Math.round(moneyOut * 100) / 100,
  }
}

async function categoryTotal(
  lines: Line[],
  category: string,
  monthKey: string,
  currency: string,
) {
  let total = 0
  for (const line of lines) {
    if (line.category !== category || !line.ts.startsWith(monthKey)) {
      continue
    }
    const amount = line.debit > 0 ? line.debit : -line.credit
    const value = await convertAmount(amount, line.currency, currency)
    if (value == null) {
      return null
    }
    total += value
  }
  return Math.round(total * 100) / 100
}
