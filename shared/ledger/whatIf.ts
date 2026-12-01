import {
  dayNumber,
  goalProgress,
  paceForPeriod,
} from './goalProgress.ts'
import { fromCents, toCents } from './money.ts'

export type WindowLine = {
  ts: string
  category: string
  amount: number
  direction: 'in' | 'out'
}

export function savingScenario(
  goal: { target: number; createdAt: string; completion: string },
  transactions: {
    ts: string
    debit: number
    credit: number
    category: string
  }[],
  today: string,
  adjustments?: { direction: 'in' | 'out'; amount: number }[],
) {
  const base = goalProgress(goal, transactions, today)
  const todayNumber = dayNumber(today)
  const days = Math.max(base.daysLeft, 0)
  const startNumber = todayNumber == null ? null : todayNumber - days + 1
  const goalStart = goal.createdAt.replaceAll('-', '')
  const lines: WindowLine[] = []
  let income = 0
  let expense = 0
  if (days > 0 && startNumber != null && todayNumber != null) {
    for (const transaction of transactions) {
      const key = transaction.ts.slice(0, 8)
      if (key < goalStart) {
        continue
      }
      const stamp = dayNumber(
        `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}`,
      )
      if (stamp == null || stamp < startNumber || stamp > todayNumber) {
        continue
      }
      if (transaction.debit > 0) {
        income += toCents(transaction.debit)
        lines.push({
          ts: transaction.ts,
          category: transaction.category,
          amount: transaction.debit,
          direction: 'in',
        })
      } else if (transaction.credit > 0) {
        expense += toCents(transaction.credit)
        lines.push({
          ts: transaction.ts,
          category: transaction.category,
          amount: transaction.credit,
          direction: 'out',
        })
      }
    }
  }
  income = fromCents(income)
  expense = fromCents(expense)
  const source =
    adjustments ??
    lines.map((line) => ({ direction: line.direction, amount: line.amount }))
  let forwardCents = 0
  for (const item of source) {
    const amount = Number.isFinite(item.amount) ? Math.max(0, item.amount) : 0
    forwardCents += item.direction === 'in' ? toCents(amount) : -toCents(amount)
  }
  const forward = fromCents(forwardCents)
  const outcome = goalProgress(goal, transactions, today, {
    monthly: paceForPeriod(forward, days),
  })
  lines.sort((left, right) => right.ts.localeCompare(left.ts))
  return {
    base,
    days,
    income,
    expense,
    forward,
    lines,
    outcome,
  }
}
