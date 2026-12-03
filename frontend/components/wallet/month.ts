import type { Transaction } from '@monledger/shared/schema/index'
import { fromCents, toCents } from '@monledger/shared/ledger/money'
import { transactionAmount } from '@/lib/format'

const monthLabels = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export function shiftMonth(month: string, delta: number) {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return month
  }
  const date = new Date(
    Date.UTC(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)) - 1 + delta,
      1,
    ),
  )
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthsEnding(month: string, count: number) {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return []
  }
  let year = Number(month.slice(0, 4))
  let part = Number(month.slice(5, 7))
  const months: string[] = []
  for (let index = 0; index < count; index += 1) {
    months.push(`${year}-${String(part).padStart(2, '0')}`)
    part -= 1
    if (part === 0) {
      part = 12
      year -= 1
    }
  }
  return months.reverse()
}

function summarizeTransactions(monthTransactions: Transaction[]) {
  let moneyInCents = 0
  let moneyOutCents = 0
  const categoryTotals = new Map<string, number>()
  const incomeTotals = new Map<string, number>()
  const spendingTotals = new Map<string, number>()
  for (const transaction of monthTransactions) {
    moneyInCents += toCents(transaction.debit)
    moneyOutCents += toCents(transaction.credit)
    categoryTotals.set(
      transaction.category,
      (categoryTotals.get(transaction.category) ?? 0) +
        toCents(transactionAmount(transaction)),
    )
    if (transaction.debit > 0) {
      incomeTotals.set(
        transaction.category,
        (incomeTotals.get(transaction.category) ?? 0) +
          toCents(transaction.debit),
      )
    }
    if (transaction.credit > 0) {
      spendingTotals.set(
        transaction.category,
        (spendingTotals.get(transaction.category) ?? 0) +
          toCents(transaction.credit),
      )
    }
  }
  function ranked(map: Map<string, number>) {
    return [...map.entries()]
      .map(([name, cents]) => [name, fromCents(cents)] as [string, number])
      .sort((a, b) => {
        const bySize = b[1] - a[1]
        return bySize === 0 ? a[0].localeCompare(b[0]) : bySize
      })
  }
  const categories = [...categoryTotals.entries()]
    .map(([name, cents]) => [name, fromCents(cents)] as [string, number])
    .sort((a, b) => {
      const bySize = Math.abs(b[1]) - Math.abs(a[1])
      return bySize === 0 ? a[0].localeCompare(b[0]) : bySize
    })
  const incomeByCategory = ranked(incomeTotals)
  const spendingByCategory = ranked(spendingTotals)
  const largestCategory = categories.reduce(
    (peak, [, total]) => Math.max(peak, Math.abs(total)),
    0,
  )
  return {
    monthTransactions,
    moneyIn: fromCents(moneyInCents),
    moneyOut: fromCents(moneyOutCents),
    categories,
    incomeByCategory,
    spendingByCategory,
    largestCategory,
  }
}

export function summarizeMonth(transactions: Transaction[], month: string) {
  const monthKey = month.replace('-', '')
  const monthTransactions = transactions.filter((transaction) =>
    monthKey.length === 6 ? transaction.ts.startsWith(monthKey) : false,
  )
  return summarizeTransactions(monthTransactions)
}

export function chartEndFor(chartEnd: string, next: string, count = 6) {
  if (chartEnd === '' || !monthsEnding(chartEnd, count).includes(next)) {
    return next
  }
  return chartEnd
}

export function monthTrend(transactions: Transaction[], month: string) {
  const trend = monthsEnding(month, 6).map((key) => {
    const prefix = key.replace('-', '')
    let inflowCents = 0
    let outflowCents = 0
    for (const transaction of transactions) {
      if (!transaction.ts.startsWith(prefix)) {
        continue
      }
      inflowCents += toCents(transaction.debit)
      outflowCents += toCents(transaction.credit)
    }
    return {
      key,
      label: monthLabels[Number(key.slice(5, 7)) - 1] ?? key,
      inflow: fromCents(inflowCents),
      outflow: fromCents(outflowCents),
    }
  })
  return trend
}

export type PeriodGrain = 'months' | 'weeks' | 'days'

export type TrendPoint = {
  key: string
  label: string
  inflow: number
  outflow: number
  startDay: string
  endDay: string
}

function dayKey(ts: string) {
  return ts.length >= 8 ? ts.slice(0, 8) : ''
}

function utcDay(year: number, monthIndex: number, day: number) {
  return new Date(Date.UTC(year, monthIndex, day))
}

function formatDay(date: Date) {
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`
}

function mondayOf(day: string) {
  const date = utcDay(
    Number(day.slice(0, 4)),
    Number(day.slice(4, 6)) - 1,
    Number(day.slice(6, 8)),
  )
  const weekday = date.getUTCDay()
  const offset = weekday === 0 ? -6 : 1 - weekday
  date.setUTCDate(date.getUTCDate() + offset)
  return formatDay(date)
}

function addDays(day: string, delta: number) {
  const date = utcDay(
    Number(day.slice(0, 4)),
    Number(day.slice(4, 6)) - 1,
    Number(day.slice(6, 8)),
  )
  date.setUTCDate(date.getUTCDate() + delta)
  return formatDay(date)
}

function aggregateRange(
  transactions: Transaction[],
  startDay: string,
  endDay: string,
) {
  let inflowCents = 0
  let outflowCents = 0
  for (const transaction of transactions) {
    const day = dayKey(transaction.ts)
    if (day < startDay || day > endDay) {
      continue
    }
    inflowCents += toCents(transaction.debit)
    outflowCents += toCents(transaction.credit)
  }
  return {
    inflow: fromCents(inflowCents),
    outflow: fromCents(outflowCents),
  }
}

/** Calendar weeks (Mon–Sun) that overlap the given YYYY-MM month. */
function weeksInMonth(month: string): TrendPoint[] {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return []
  }
  const year = Number(month.slice(0, 4))
  const monthIndex = Number(month.slice(5, 7)) - 1
  const first = utcDay(year, monthIndex, 1)
  const last = utcDay(year, monthIndex + 1, 0)
  const monthStart = formatDay(first)
  const monthEnd = formatDay(last)
  let cursor = mondayOf(monthStart)
  const weeks: TrendPoint[] = []
  let index = 1
  while (cursor <= monthEnd) {
    const end = addDays(cursor, 6)
    const startClamped = cursor < monthStart ? monthStart : cursor
    const endClamped = end > monthEnd ? monthEnd : end
    weeks.push({
      key: `w:${cursor}`,
      label: `W${index}`,
      inflow: 0,
      outflow: 0,
      startDay: startClamped,
      endDay: endClamped,
    })
    cursor = addDays(cursor, 7)
    index += 1
  }
  return weeks
}

export function weekTrend(
  transactions: Transaction[],
  month: string,
): TrendPoint[] {
  return weeksInMonth(month).map((week) => {
    const totals = aggregateRange(transactions, week.startDay, week.endDay)
    return { ...week, ...totals }
  })
}

function daysInWeek(weekStartMonday: string): TrendPoint[] {
  const days: TrendPoint[] = []
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(weekStartMonday, i)
    days.push({
      key: `d:${day}`,
      label: labels[i] ?? day.slice(6, 8),
      inflow: 0,
      outflow: 0,
      startDay: day,
      endDay: day,
    })
  }
  return days
}

export function dayTrend(
  transactions: Transaction[],
  weekStartMonday: string,
): TrendPoint[] {
  return daysInWeek(weekStartMonday).map((day) => {
    const totals = aggregateRange(transactions, day.startDay, day.endDay)
    return { ...day, ...totals }
  })
}

export function shiftWeek(weekStartMonday: string, deltaWeeks: number) {
  if (!/^\d{8}$/.test(weekStartMonday)) {
    return weekStartMonday
  }
  return addDays(weekStartMonday, deltaWeeks * 7)
}

export function formatWeekOf(weekStartMonday: string) {
  if (!/^\d{8}$/.test(weekStartMonday)) {
    return ''
  }
  const day = Number(weekStartMonday.slice(6, 8))
  const label = monthLabels[Number(weekStartMonday.slice(4, 6)) - 1] ?? ''
  return `${day} ${label}`
}

export function defaultWeekStartForMonth(month: string, todayYmd: string) {
  const weeks = weeksInMonth(month)
  if (weeks.length === 0) {
    return ''
  }
  const todayDay = todayYmd.replaceAll('-', '')
  const hit = weeks.find(
    (week) => todayDay >= week.startDay && todayDay <= week.endDay,
  )
  const monday = (hit ?? weeks[0])!.key.replace(/^w:/, '')
  return monday
}

export function summarizeRange(
  transactions: Transaction[],
  startDay: string,
  endDay: string,
) {
  return summarizeTransactions(
    filterTransactionsByDayRange(transactions, startDay, endDay),
  )
}

function filterTransactionsByDayRange(
  transactions: Transaction[],
  startDay: string,
  endDay: string,
) {
  return transactions.filter((transaction) => {
    const day = dayKey(transaction.ts)
    return day >= startDay && day <= endDay
  })
}
