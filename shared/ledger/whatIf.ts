import { dayNumber, goalProgress } from './goalProgress.ts'
import { fromCents, toCents } from './money.ts'

const averageMonthDays = 30.4375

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
  const elapsedMonths = Math.max(base.elapsedDays / averageMonthDays, 1)
  const goalStart = goal.createdAt.replaceAll('-', '')
  const lines: WindowLine[] = []
  let incomeCents = 0
  let expenseCents = 0
  if (todayNumber != null) {
    for (const transaction of transactions) {
      const key = transaction.ts.slice(0, 8)
      if (key < goalStart) {
        continue
      }
      const stamp = dayNumber(
        `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}`,
      )
      if (stamp == null || stamp > todayNumber) {
        continue
      }
      if (transaction.debit > 0) {
        incomeCents += toCents(transaction.debit)
        lines.push({
          ts: transaction.ts,
          category: transaction.category,
          amount: transaction.debit,
          direction: 'in',
        })
      } else if (transaction.credit > 0) {
        expenseCents += toCents(transaction.credit)
        lines.push({
          ts: transaction.ts,
          category: transaction.category,
          amount: transaction.credit,
          direction: 'out',
        })
      }
    }
  }
  const income = fromCents(incomeCents)
  const expense = fromCents(expenseCents)
  let monthlyCents = 0
  if (adjustments != null) {
    for (const item of adjustments) {
      const amount = Number.isFinite(item.amount) ? Math.max(0, item.amount) : 0
      monthlyCents +=
        item.direction === 'in' ? toCents(amount) : -toCents(amount)
    }
  } else {
    monthlyCents = Math.round((incomeCents - expenseCents) / elapsedMonths)
  }
  const forward = fromCents(monthlyCents)
  const outcome = goalProgress(goal, transactions, today, {
    monthly: forward,
  })
  lines.sort((left, right) => right.ts.localeCompare(left.ts))
  return {
    base,
    days,
    elapsedMonths,
    income,
    expense,
    forward,
    lines,
    outcome,
  }
}
