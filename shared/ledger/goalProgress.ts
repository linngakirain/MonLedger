import { fromCents, subMoney, toCents } from './money.ts'

const averageMonthDays = 30.4375

export function dayNumber(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match == null) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return Math.round(date.getTime() / 86_400_000)
}

export function paceForPeriod(amount: number, days: number) {
  if (days <= 0) {
    return 0
  }
  return fromCents(Math.round((toCents(amount) * averageMonthDays) / days))
}

export function goalProgress(
  goal: { target: number; createdAt: string; completion: string },
  transactions: { ts: string; debit: number; credit: number }[],
  today: string,
  assumption?: { monthly?: number },
) {
  const start = goal.createdAt.replaceAll('-', '')
  let incomeCents = 0
  let expenditureCents = 0
  for (const transaction of transactions) {
    if (transaction.ts.slice(0, 8) < start) {
      continue
    }
    incomeCents += toCents(transaction.debit)
    expenditureCents += toCents(transaction.credit)
  }
  const income = fromCents(incomeCents)
  const expenditure = fromCents(expenditureCents)
  const saved = fromCents(incomeCents - expenditureCents)
  const savingsRate = income === 0 ? null : saved / income
  const createdDay = dayNumber(goal.createdAt)
  const currentDay = dayNumber(today)
  const completionDay = dayNumber(goal.completion)
  const elapsedDays =
    createdDay == null || currentDay == null
      ? 1
      : Math.max(1, currentDay - createdDay + 1)
  const daysLeft =
    currentDay == null || completionDay == null ? 0 : completionDay - currentDay
  const reached = saved >= goal.target
  const deadlinePassed = daysLeft < 0 && !reached
  let requiredMonthly: number | null
  let projected: number
  if (reached) {
    requiredMonthly = 0
    projected = saved
  } else if (daysLeft < 0) {
    requiredMonthly = null
    projected = saved
  } else if (daysLeft === 0) {
    requiredMonthly = Math.max(0, subMoney(goal.target, saved))
    projected = saved
  } else {
    const needCents = Math.max(0, toCents(goal.target) - toCents(saved))
    requiredMonthly = fromCents(
      Math.round((needCents * averageMonthDays) / daysLeft),
    )
    const projectedAddCents =
      assumption?.monthly != null && Number.isFinite(assumption.monthly)
        ? Math.round(
            (toCents(assumption.monthly) * daysLeft) / averageMonthDays,
          )
        : Math.round(
            ((incomeCents - expenditureCents) * daysLeft) / elapsedDays,
          )
    projected = fromCents(toCents(saved) + projectedAddCents)
  }
  const likelihood = reached
    ? 1
    : deadlinePassed || goal.target <= 0
      ? 0
      : Math.min(1, Math.max(0, projected / goal.target))
  return {
    income,
    expenditure,
    saved,
    savingsRate,
    requiredMonthly,
    projected,
    likelihood,
    deadlinePassed,
    reached,
    elapsedDays,
    daysLeft,
  }
}
