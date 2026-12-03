'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Transaction } from '@monledger/shared/schema/index'
import { Input } from '@/components/ui/input'
import { formatMoney } from '@/lib/format'
import { CategoryChart } from '@/components/wallet/category-chart'
import {
  chartEndFor,
  dayTrend,
  defaultWeekStartForMonth,
  formatWeekOf,
  monthTrend,
  shiftMonth,
  shiftWeek,
  summarizeMonth,
  summarizeRange,
  weekTrend,
  type PeriodGrain,
  type TrendPoint,
} from '@/components/wallet/month'
import { MonthTrend } from '@/components/wallet/month-trend'
import { CategoryDonut } from '@/components/wallet/spending-donut'

function todayLocalYmd() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

export function MonthPanel({
  transactions,
  month,
  onMonth,
  currency,
  layout = 'default',
}: {
  transactions: Transaction[]
  month: string
  onMonth: (month: string) => void
  currency: string
  layout?: 'default' | 'summary'
}) {
  const [opened, setOpened] = useState(month)
  const [chartEnd, setChartEnd] = useState(month)
  const [grain, setGrain] = useState<PeriodGrain>('months')
  const [weekStart, setWeekStart] = useState('')
  const [selectedKey, setSelectedKey] = useState(month)

  useEffect(() => {
    if (month === '') {
      return
    }
    setOpened((current) => (current === '' ? month : current))
    setChartEnd((current) => chartEndFor(current, month))
    const nextWeek = defaultWeekStartForMonth(month, todayLocalYmd())
    setWeekStart(nextWeek)
    if (grain === 'months') {
      setSelectedKey(month)
    } else if (grain === 'weeks') {
      setSelectedKey(`w:${nextWeek}`)
    } else if (nextWeek !== '') {
      setSelectedKey(`d:${nextWeek}`)
    }
  }, [month])

  useEffect(() => {
    if (month === '') {
      return
    }
    if (grain === 'months') {
      setSelectedKey(month)
      return
    }
    const nextWeek =
      weekStart === ''
        ? defaultWeekStartForMonth(month, todayLocalYmd())
        : weekStart
    if (weekStart === '' && nextWeek !== '') {
      setWeekStart(nextWeek)
    }
    if (grain === 'weeks') {
      setSelectedKey(`w:${nextWeek}`)
      return
    }
    setSelectedKey(`d:${nextWeek}`)
  }, [grain])

  const monthPoints: TrendPoint[] = useMemo(() => {
    return monthTrend(transactions, chartEnd === '' ? month : chartEnd).map(
      (row) => ({
        ...row,
        startDay: `${row.key.replace('-', '')}01`,
        endDay: `${row.key.replace('-', '')}31`,
      }),
    )
  }, [transactions, chartEnd, month])

  const weekPoints = useMemo(
    () => (month === '' ? [] : weekTrend(transactions, month)),
    [transactions, month],
  )

  const dayPoints = useMemo(() => {
    if (weekStart === '') {
      return []
    }
    return dayTrend(transactions, weekStart)
  }, [transactions, weekStart])

  const trend =
    grain === 'months'
      ? monthPoints
      : grain === 'weeks'
        ? weekPoints
        : dayPoints

  const selectedPoint =
    trend.find((row) => row.key === selectedKey) ??
    trend[trend.length - 1] ??
    null

  const summary =
    layout === 'summary' && grain !== 'months' && selectedPoint != null
      ? summarizeRange(
          transactions,
          selectedPoint.startDay,
          selectedPoint.endDay,
        )
      : summarizeMonth(transactions, month)

  const balance = summary.moneyIn - summary.moneyOut

  const todayYmd = todayLocalYmd()
  const todayWeek = defaultWeekStartForMonth(todayYmd.slice(0, 7), todayYmd)
  const dayLaterDisabled =
    weekStart === '' || todayWeek === '' || weekStart >= todayWeek

  const chartTitle =
    grain === 'months'
      ? 'By month'
      : grain === 'weeks'
        ? `Weeks in ${month}`
        : weekStart === ''
          ? 'Days in week'
          : `Days in week of ${formatWeekOf(weekStart)}`

  const trendSection =
    trend.length === 0 ? null : (
      <section className="border-border bg-muted/40 -mx-5 border-y px-5 py-5">
        <MonthTrend
          trend={trend}
          selectedKey={selectedKey}
          grain={grain}
          onGrain={setGrain}
          title={chartTitle}
          currency={currency}
          showNav
          onSelect={(key) => {
            setSelectedKey(key)
            if (grain === 'months') {
              onMonth(key)
              return
            }
            if (grain === 'weeks' && key.startsWith('w:')) {
              setWeekStart(key.slice(2))
              return
            }
            if (grain === 'days' && key.startsWith('d:')) {
              setSelectedKey(key)
            }
          }}
          onEarlier={() => {
            if (grain === 'days') {
              if (weekStart === '') {
                return
              }
              const next = shiftWeek(weekStart, -1)
              setWeekStart(next)
              setSelectedKey(`d:${next}`)
              return
            }
            if (month !== '') {
              onMonth(shiftMonth(month, -1))
            }
          }}
          onLater={() => {
            if (grain === 'days') {
              if (dayLaterDisabled || weekStart === '') {
                return
              }
              const next = shiftWeek(weekStart, 1)
              setWeekStart(next)
              setSelectedKey(`d:${next}`)
              return
            }
            if (month !== '' && opened !== '' && month < opened) {
              onMonth(shiftMonth(month, 1))
            }
          }}
          laterDisabled={
            grain === 'days'
              ? dayLaterDisabled
              : month === '' || opened === '' || month >= opened
          }
        />
      </section>
    )

  const periodSubtitle =
    grain === 'months'
      ? 'Selected month'
      : grain === 'weeks'
        ? 'Selected week'
        : 'Selected day'

  const totalsSection = (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight">Totals</h2>
          <p className="text-muted-foreground mt-1 text-sm font-medium">
            {periodSubtitle}
          </p>
        </div>
        <Input
          type="month"
          aria-label="Month"
          value={month}
          className="w-full sm:w-44"
          onChange={(event) => onMonth(event.target.value)}
        />
      </div>
      <dl
        className={`mt-3 grid max-w-md text-sm ${
          layout === 'summary' ? 'grid-cols-3' : 'grid-cols-2'
        }`}
      >
        <div className="min-w-0 border-b py-3 pr-4">
          <dt className="text-muted-foreground text-xs font-medium tracking-[0.14em] uppercase">
            {layout === 'summary' ? 'Income' : 'In'}
          </dt>
          <dd className="text-income mt-1 tabular-nums font-normal">
            {formatMoney(summary.moneyIn)} {currency}
          </dd>
        </div>
        <div
          className={`min-w-0 border-b py-3 ${
            layout === 'summary' ? 'pr-4' : ''
          }`}
        >
          <dt className="text-muted-foreground text-xs font-medium tracking-[0.14em] uppercase">
            {layout === 'summary' ? 'Spending' : 'Out'}
          </dt>
          <dd className="text-destructive mt-1 tabular-nums font-normal">
            {formatMoney(-summary.moneyOut)} {currency}
          </dd>
        </div>
        {layout === 'summary' ? (
          <div className="min-w-0 border-b py-3">
            <dt className="text-muted-foreground text-xs font-medium tracking-[0.14em] uppercase">
              Balance
            </dt>
            <dd
              className={`mt-1 tabular-nums font-normal ${
                balance < 0 ? 'text-destructive' : 'text-income'
              }`}
            >
              {formatMoney(balance)} {currency}
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  )

  if (layout === 'summary') {
    return (
      <div className="space-y-6">
        {totalsSection}
        <CategoryDonut
          incomeByCategory={summary.incomeByCategory}
          spendingByCategory={summary.spendingByCategory}
          currency={currency}
        />
        {trendSection}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {trendSection}
      {totalsSection}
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
