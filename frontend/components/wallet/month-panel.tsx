import type { Transaction } from '@monledger/shared/schema/index'
import { Input } from '@/components/ui/input'
import { formatMoney } from '@/lib/format'
import { CategoryChart } from '@/components/wallet/category-chart'
import { monthTrend, summarizeMonth } from '@/components/wallet/month'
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
  const trend = monthTrend(transactions, month)
  return (
    <>
      <MonthTrend
        trend={trend}
        month={month}
        onSelect={onMonth}
        currency={currency}
      />
      <div className="mt-6 flex flex-col gap-3 first:mt-0 sm:flex-row sm:items-end sm:justify-between">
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
      <CategoryChart
        categories={summary.categories}
        largestCategory={summary.largestCategory}
        currency={currency}
      />
    </>
  )
}

export function monthTransactions(transactions: Transaction[], month: string) {
  return summarizeMonth(transactions, month).monthTransactions
}
