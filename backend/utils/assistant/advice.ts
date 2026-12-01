import type { Pool } from 'pg'
import { formatDollar } from '../../../frontend/lib/format.ts'
import {
  fromCents,
  roundMoney,
  subMoney,
  sumMoney,
  toCents,
} from '../../../shared/ledger/money.ts'
import {
  chatCompletions,
  type GenaiModel,
} from '#src/utils/genai/chatCompletions'
import { convertAmount } from '../../routes/ledger/rates.ts'
import {
  categoryNetFacts,
  goalStatusFacts,
  loadLinesSince,
  loadMonthsLines,
  monthName,
  monthTotals,
  priorMonth,
  recentMonthKeys,
  spendVsPriorFacts,
  walletBalanceFacts,
  type GoalRow,
} from './tools.ts'

const ROUTER_MODEL: GenaiModel = 'DeepSeek-V4-Flash'
const averageMonthDays = 30.4375

type AdviceNetRow = {
  cat: string
  net: number
}

type AdviceMonthSummary = {
  id: string
  items: AdviceNetRow[]
}

type AdviceFacts = {
  ccy: string
  total: number
  month: {
    id: string
    label: string
    in: number
    out: number
    tb: AdviceNetRow[]
  }
  months: AdviceMonthSummary[]
  vsPrior: {
    priorId: string
    priorLabel: string
    currentOut: number
    priorOut: number
    delta: number
  } | null
  goal: {
    name: string
    ccy: string
    target: number
    saved: number
    need: number
    reqMo: number | null
    daysLeft: number
    reached: boolean
    overdue: boolean
    likelyPct: number
  } | null
}

export function matchGoal(goals: GoalRow[], named: string | undefined) {
  if (named == null || named.trim() === '') {
    return null
  }
  return (
    goals.find((item) => item.name.toLowerCase() === named.toLowerCase()) ??
    null
  )
}

/** Tiny classify: pick a goal name from the question when UI did not send one. */
export async function inferGoalName(
  apiKey: string,
  question: string,
  goals: string[],
) {
  if (goals.length === 0) {
    return null
  }
  if (goals.length === 1) {
    return goals[0] ?? null
  }
  const text = await chatCompletions({
    apiKey,
    model: ROUTER_MODEL,
    temperature: 0,
    top_p: 1,
    max_tokens: 80,
    thinking: { type: 'disabled' },
    timeoutMs: 10000,
    messages: [
      {
        role: 'system',
        content:
          'Pick which saving goal the user means. Reply with JSON only: {"goal":"<name>"} or {"goal":null}. Do not include amounts.',
      },
      {
        role: 'user',
        content: [
          `Goals: ${goals.join(', ')}.`,
          `Question: ${question}`,
        ].join('\n'),
      },
    ],
  })
  if (text == null) {
    return null
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) {
    return null
  }
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as {
      goal?: string | null
    }
    if (parsed.goal == null || typeof parsed.goal !== 'string') {
      return null
    }
    const hit = goals.find(
      (name) => name.toLowerCase() === parsed.goal!.trim().toLowerCase(),
    )
    return hit ?? null
  } catch {
    return null
  }
}

export async function resolveAdviceGoal(
  apiKey: string,
  goals: GoalRow[],
  preferred: string | undefined,
  question: string,
): Promise<
  | { ok: true; goal: GoalRow | null }
  | { ok: false; error: 'missing' | 'incomplete' | 'ambiguous' }
> {
  let goal = matchGoal(goals, preferred)
  if (goal == null && preferred != null && preferred.trim() !== '') {
    return { ok: false, error: 'missing' }
  }
  if (goal == null) {
    if (goals.length === 1) {
      goal = goals[0] ?? null
    } else if (goals.length > 1) {
      const inferred = await inferGoalName(
        apiKey,
        question,
        goals.map((item) => item.name),
      )
      goal = matchGoal(goals, inferred ?? undefined)
      if (goal == null) {
        return { ok: false, error: 'ambiguous' }
      }
    }
  }
  if (goal != null && (goal.currency === '' || goal.completion === '')) {
    return { ok: false, error: 'incomplete' }
  }
  return { ok: true, goal }
}

function ymFromKey(monthKey: string) {
  return `${monthKey.slice(0, 4)}-${monthKey.slice(4, 6)}`
}

export function factsForLlm(facts: AdviceFacts) {
  return {
    ccy: facts.ccy,
    total: facts.total,
    month: {
      id: facts.month.id,
      label: facts.month.label,
      in: facts.month.in,
      out: facts.month.out,
      tb: facts.month.tb,
    },
    months: facts.months,
    vsPrior:
      facts.vsPrior == null
        ? null
        : {
            priorId: facts.vsPrior.priorId,
            priorLabel: facts.vsPrior.priorLabel,
            currentOut: facts.vsPrior.currentOut,
            priorOut: facts.vsPrior.priorOut,
            delta: facts.vsPrior.delta,
          },
    goal:
      facts.goal == null
        ? null
        : {
            name: facts.goal.name,
            target: facts.goal.target,
            saved: facts.goal.saved,
            need: facts.goal.need,
            reqMo: facts.goal.reqMo,
            daysLeft: facts.goal.daysLeft,
            ...(facts.goal.ccy !== facts.ccy ? { ccy: facts.goal.ccy } : {}),
          },
  }
}

function resolveReplyPath(root: unknown, path: string): unknown {
  let current: unknown = root
  for (const part of path.split('.')) {
    if (current == null || typeof current !== 'object') {
      return undefined
    }
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

function isPlainCountPath(path: string) {
  return /(^|\.)(daysLeft)$/.test(path)
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function formatReplyValue(path: string, value: unknown): string {
  if (value == null) {
    return ''
  }
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (isPlainCountPath(path)) {
      return String(Math.round(value))
    }
    // Wording ("up"/"down") carries direction; show magnitude only.
    if (/(^|\.)delta$/.test(path)) {
      return formatDollar(Math.abs(value))
    }
    return formatDollar(value)
  }
  return ''
}

type AdviceReplySections = {
  total: boolean
  month: boolean
  goal: boolean
  months: boolean
  vsPrior: boolean
}

/** Map literal Fact names / day counts the model typed into {{paths}}. */
function normalizeAdvicePlaceholders(
  reply: string,
  facts: AdviceFacts,
): string {
  let text = reply.trim().replace(/\*\*|__/g, '')
  const vars = factsForLlm(facts)
  if (facts.goal != null) {
    text = text.replace(
      new RegExp(`\\b${escapeRegExp(facts.goal.name)}\\b`, 'gi'),
      '{{goal.name}}',
    )
    text = text.replace(/~\s*\d+\s*days?\b/gi, '~{{goal.daysLeft}} days')
    text = text.replace(/\b\d+\s*days?\b/gi, '{{goal.daysLeft}} days')
  }
  const categories = vars.month.tb
    .map((row, index) => ({ index, cat: row.cat }))
    .filter((row) => row.cat.length > 0)
    .sort((a, b) => b.cat.length - a.cat.length)
  for (const row of categories) {
    text = text.replace(
      new RegExp(`\\b${escapeRegExp(row.cat)}\\b`, 'gi'),
      `{{month.tb.${row.index}.cat}}`,
    )
  }
  text = text.replace(/\s*\bHKD\b/gi, '')
  return text
}

function sectionsFromPlaceholders(template: string): AdviceReplySections {
  return {
    total: /\{\{\s*total\s*\}\}/.test(template),
    month: /\{\{\s*month[.\s]/.test(template),
    goal: /\{\{\s*goal[.\s]/.test(template),
    months: /\{\{\s*months[.\s]/.test(template),
    vsPrior: /\{\{\s*vsPrior[.\s]/.test(template),
  }
}

/** Normalize placeholders, derive UI sections, fill Fact values. */
export function fillAdviceReply(
  reply: string,
  facts: AdviceFacts,
): { reply: string; sections: AdviceReplySections } {
  let text = normalizeAdvicePlaceholders(reply, facts)
  const sections = sectionsFromPlaceholders(text)
  const slots: string[] = []
  text = text.replace(/\{\{\s*[a-zA-Z0-9_.]+\s*\}\}/g, (match) => {
    slots.push(match)
    return `\u0000${slots.length - 1}\u0000`
  })
  text = text.replace(/[−-]?\s*(?:HK\$|\$)\s*[\d,]+(?:\.\d{1,2})?/gi, '')
  text = text.replace(/\b\d{1,3}(?:,\d{3})+(?:\.\d{2})?\b/g, '')
  text = text.replace(/\b\d+\.\d{2}\b/g, '')
  text = text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => {
    return slots[Number(index)] ?? ''
  })
  if (text.includes('{{')) {
    const vars = factsForLlm(facts)
    text = text.replace(
      /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g,
      (_match, path: string) =>
        formatReplyValue(path, resolveReplyPath(vars, path)),
    )
  }
  return {
    reply: text
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([.,;:!?)])/g, '$1')
      .trim(),
    sections,
  }
}

export async function buildAdviceFacts(
  db: Pool,
  userId: number,
  month: string,
  today: string,
  displayCurrency: string,
  goal: GoalRow | null,
): Promise<{ ok: true; facts: AdviceFacts } | { ok: false; error: 'rates' }> {
  const monthKey = month.replace('-', '')
  const monthKeys = recentMonthKeys(month, 3)

  const [balances, monthLines] = await Promise.all([
    walletBalanceFacts(db, userId),
    loadMonthsLines(db, userId, monthKeys),
  ])
  if (balances == null) {
    return { ok: false, error: 'rates' }
  }

  const displayBalances: number[] = []
  for (const wallet of balances.wallets) {
    if (wallet.displayBalance == null) {
      return { ok: false, error: 'rates' }
    }
    displayBalances.push(wallet.displayBalance)
  }
  const total = sumMoney(displayBalances)

  const previous = priorMonth(month)
  const previousKey = previous.replace('-', '')
  const currentLines = monthLines.filter((line) => line.ts.startsWith(monthKey))
  const priorLines = monthLines.filter((line) =>
    line.ts.startsWith(previousKey),
  )
  const totals = await monthTotals(currentLines, displayCurrency)
  if (totals == null) {
    return { ok: false, error: 'rates' }
  }
  const compare = await spendVsPriorFacts(
    currentLines,
    priorLines,
    displayCurrency,
  )
  if (compare == null) {
    return { ok: false, error: 'rates' }
  }
  const tbRows = await categoryNetFacts(currentLines, displayCurrency)
  if (tbRows == null) {
    return { ok: false, error: 'rates' }
  }
  const tb: AdviceNetRow[] = tbRows
    .slice(0, 10)
    .map((item) => ({ cat: item.name, net: item.net }))

  const months: AdviceMonthSummary[] = []
  for (const key of monthKeys) {
    if (key === monthKey) {
      continue // current month covered by month.tb
    }
    const lines = monthLines.filter((line) => line.ts.startsWith(key))
    const items = await categoryNetFacts(lines, displayCurrency)
    if (items == null) {
      return { ok: false, error: 'rates' }
    }
    months.push({
      id: ymFromKey(key),
      items: items.slice(0, 6).map((item) => ({ cat: item.name, net: item.net })),
    })
  }

  let goalFacts: AdviceFacts['goal'] = null
  if (goal != null) {
    const since = await loadLinesSince(
      db,
      userId,
      goal.createdAt.replaceAll('-', ''),
    )
    const progress = await goalStatusFacts(goal, since, today)
    if (progress.error === 'rates') {
      return { ok: false, error: 'rates' }
    }
    if (progress.error == null) {
      const totalInGoalCcy = await convertAmount(
        total,
        displayCurrency,
        goal.currency,
      )
      if (totalInGoalCcy == null) {
        return { ok: false, error: 'rates' }
      }
      const funded = roundMoney(totalInGoalCcy)
      const need = Math.max(0, subMoney(goal.target, funded))
      const reached = need <= 0
      const daysLeft = progress.daysLeft
      const overdue = daysLeft < 0 && !reached
      let reqMo: number | null
      if (reached) {
        reqMo = 0
      } else if (daysLeft < 0) {
        reqMo = null
      } else if (daysLeft === 0) {
        reqMo = need
      } else {
        reqMo = fromCents(
          Math.round((toCents(need) * averageMonthDays) / daysLeft),
        )
      }
      const likelyPct = reached
        ? 100
        : overdue || goal.target <= 0
          ? 0
          : Math.round(
              Math.min(1, Math.max(0, funded / goal.target)) * 100,
            )
      goalFacts = {
        name: goal.name,
        ccy: goal.currency,
        target: goal.target,
        saved: funded,
        need,
        reqMo,
        daysLeft,
        reached,
        overdue,
        likelyPct,
      }
    }
  }

  return {
    ok: true,
    facts: {
      ccy: displayCurrency,
      total,
      month: {
        id: month,
        label: monthName(month),
        in: totals.moneyIn,
        out: totals.moneyOut,
        tb,
      },
      months,
      vsPrior: {
        priorId: previous,
        priorLabel: monthName(previous),
        currentOut: compare.currentOut,
        priorOut: compare.priorOut,
        delta: compare.delta,
      },
      goal: goalFacts,
    },
  }
}

