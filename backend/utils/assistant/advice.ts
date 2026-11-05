import type { Pool } from 'pg'
import { formatMoney } from '../../../frontend/lib/format.ts'
import {
  chatCompletions,
  type GenaiModel,
} from '#src/utils/genai/chatCompletions'
import {
  goalStatusFacts,
  loadLinesSince,
  loadMonthsLines,
  monthName,
  monthTotals,
  priorMonth,
  spendVsPriorFacts,
  topCategoryFacts,
  type GoalRow,
} from './tools.ts'

const ROUTER_MODEL: GenaiModel = 'DeepSeek-V4-Flash'

export type AdviceFacts = {
  month: string
  displayCurrency: string
  moneyIn: number
  moneyOut: number
  topCategories: { name: string; spent: number }[]
  spendVsPrior: {
    priorMonth: string
    currentOut: number
    priorOut: number
    delta: number
  } | null
  goal: {
    name: string
    currency: string
    target: number
    saved: number
    reached: boolean
    deadlinePassed: boolean
    likelihoodPercent: number
    requiredMonthly: number | null
    projected: number
    daysLeft: number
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

export async function buildAdviceFacts(
  db: Pool,
  userId: number,
  month: string,
  today: string,
  displayCurrency: string,
  goal: GoalRow | null,
): Promise<
  | { ok: true; facts: AdviceFacts }
  | { ok: false; error: 'rates' }
> {
  const monthKey = month.replace('-', '')
  const previous = priorMonth(month)
  const previousKey = previous.replace('-', '')
  const monthLines = await loadMonthsLines(db, userId, [monthKey, previousKey])
  const currentLines = monthLines.filter((line) => line.ts.startsWith(monthKey))
  const priorLines = monthLines.filter((line) =>
    line.ts.startsWith(previousKey),
  )

  const totals = await monthTotals(currentLines, displayCurrency)
  if (totals == null) {
    return { ok: false, error: 'rates' }
  }
  const top = await topCategoryFacts(currentLines, displayCurrency, 5)
  if (top == null) {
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

  let goalFacts: AdviceFacts['goal'] = null
  if (goal != null) {
    const lines = await loadLinesSince(
      db,
      userId,
      goal.createdAt.replaceAll('-', ''),
    )
    const progress = await goalStatusFacts(goal, lines, today)
    if (progress.error === 'rates') {
      return { ok: false, error: 'rates' }
    }
    if (progress.error == null) {
      goalFacts = {
        name: progress.goal,
        currency: progress.currency,
        target: progress.target,
        saved: progress.saved,
        reached: progress.reached,
        deadlinePassed: progress.deadlinePassed,
        likelihoodPercent: Math.round(progress.likelihood * 100),
        requiredMonthly: progress.requiredMonthly,
        projected: progress.projected,
        daysLeft: progress.daysLeft,
      }
    }
  }

  return {
    ok: true,
    facts: {
      month: monthName(month),
      displayCurrency,
      moneyIn: totals.moneyIn,
      moneyOut: totals.moneyOut,
      topCategories: top,
      spendVsPrior: {
        priorMonth: monthName(previous),
        currentOut: compare.currentOut,
        priorOut: compare.priorOut,
        delta: compare.delta,
      },
      goal: goalFacts,
    },
  }
}

export function adviceFallback(facts: AdviceFacts) {
  const parts = [
    `In ${facts.month}: ${formatMoney(facts.moneyIn)} ${facts.displayCurrency} in, ${formatMoney(facts.moneyOut)} ${facts.displayCurrency} out.`,
  ]
  if (facts.topCategories.length > 0) {
    parts.push(
      `Top spending: ${facts.topCategories
        .slice(0, 3)
        .map(
          (item) =>
            `${item.name} ${formatMoney(item.spent)} ${facts.displayCurrency}`,
        )
        .join('; ')}.`,
    )
  }
  if (facts.goal != null) {
    const g = facts.goal
    const state = g.reached
      ? 'Reached'
      : g.deadlinePassed
        ? 'Deadline passed'
        : `${g.likelihoodPercent}% likely`
    parts.push(
      `${g.name}: saved ${formatMoney(g.saved)} ${g.currency} of ${formatMoney(g.target)} ${g.currency} (${state}). Required monthly: ${g.requiredMonthly == null ? 'n/a' : `${formatMoney(g.requiredMonthly)} ${g.currency}`}.`,
    )
  }
  return parts.join(' ')
}
