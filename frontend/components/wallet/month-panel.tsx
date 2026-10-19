import { useEffect, useState } from 'react'
import type { Transaction } from '@monledger/shared/schema/index'
import { Input } from '@/components/ui/input'
import { formatMoney } from '@/lib/format'
import { CategoryChart } from '@/components/wallet/category-chart'
import {
  chartEndFor,
  monthTrend,
  shiftMonth,
  summarizeMonth,
} from '@/components/wallet/month'
import { MonthTrend } from '@/components/wallet/month-trend'

export function MonthPanel({
  transactions,
  month,
  onMonth,
  currency,
}: {
  transactions: Transaction[]
  month: string
  onMonth: (month: string) => void
  currency: string
}) {
  const summary = summarizeMonth(transactions, month)
  const [opened, setOpened] = useState(month)
  const [chartEnd, setChartEnd] = useState(month)
  useEffect(() => {
    if (month === '') {
      return
    }
    setOpened((current) => (current === '' ? month : current))
    setChartEnd((current) => chartEndFor(current, month))
  }, [month])
  const trend = monthTrend(transactions, chartEnd === '' ? month : chartEnd)
  return (
    <div className="space-y-6">
      {trend.length === 0 ? null : (
        <section className="border-border bg-muted/40 -mx-5 border-y px-5 py-5">
          <MonthTrend
            trend={trend}
            month={month}
            onSelect={onMonth}
            currency={currency}
            onEarlier={() => {
              if (month !== '') {
                onMonth(shiftMonth(month, -1))
              }
            }}
            onLater={() => {
              if (month !== '' && opened !== '' && month < opened) {
                onMonth(shiftMonth(month, 1))
              }
            }}
            laterDisabled={month === '' || opened === '' || month >= opened}
          />
        </section>
      )}
      <section>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-sm font-medium">Month</h2>
          <Input
            type="month"
            aria-label="Month"
            value={month}
            className="w-full sm:w-44"
            onChange={(event) => onMonth(event.target.value)}
          />
        </div>
        <dl className="mt-3 grid max-w-md grid-cols-2">
          <div className="min-w-0 border-b py-3 pr-4">
            <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
              In
            </dt>
            <dd className="mt-1 text-sm tabular-nums">
              {formatMoney(summary.moneyIn)} {currency}
            </dd>
          </div>
          <div className="min-w-0 border-b py-3">
            <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
              Out
            </dt>
            <dd className="text-destructive mt-1 text-sm tabular-nums">
              {formatMoney(-summary.moneyOut)} {currency}
            </dd>
          </div>
        </dl>
      </section>
      {summary.categories.length === 0 ? null : (
        <section>
          <CategoryChart
            categories={summary.categories}
            largestCategory={summary.largestCategory}
            currency={currency}
          />
        </section>
      )}
    </div>
  )
}

export function monthTransactions(transactions: Transaction[], month: string) {
  return summarizeMonth(transactions, month).monthTransactions
}
