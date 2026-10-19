import type { Transaction } from '@monledger/shared/schema/index'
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

export function monthsEnding(month: string, count: number) {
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

export function summarizeMonth(transactions: Transaction[], month: string) {
  const monthKey = month.replace('-', '')
  const monthTransactions = transactions.filter((transaction) =>
    monthKey.length === 6 ? transaction.ts.startsWith(monthKey) : false,
  )
  let moneyIn = 0
  let moneyOut = 0
  const categoryTotals = new Map<string, number>()
  for (const transaction of monthTransactions) {
    moneyIn += transaction.debit
    moneyOut += transaction.credit
    categoryTotals.set(
      transaction.category,
      (categoryTotals.get(transaction.category) ?? 0) +
        transactionAmount(transaction),
    )
  }
  const categories = [...categoryTotals.entries()].sort((a, b) => {
    const bySize = Math.abs(b[1]) - Math.abs(a[1])
    return bySize === 0 ? a[0].localeCompare(b[0]) : bySize
  })
  const largestCategory = categories.reduce(
    (peak, [, total]) => Math.max(peak, Math.abs(total)),
    0,
  )
  return {
    monthTransactions,
    moneyIn: Math.round(moneyIn * 100) / 100,
    moneyOut: Math.round(moneyOut * 100) / 100,
    categories,
    largestCategory,
  }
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
    let inflow = 0
    let outflow = 0
    for (const transaction of transactions) {
      if (!transaction.ts.startsWith(prefix)) {
        continue
      }
      inflow += transaction.debit
      outflow += transaction.credit
    }
    return {
      key,
      label: monthLabels[Number(key.slice(5, 7)) - 1] ?? key,
      inflow: Math.round(inflow * 100) / 100,
      outflow: Math.round(outflow * 100) / 100,
    }
  })
  return trend
}
