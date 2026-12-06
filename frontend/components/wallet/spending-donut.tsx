'use client'

import { useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { formatMoney } from '@/lib/format'

const PALETTE = [
  'var(--foreground)',
  'var(--destructive)',
  'color-mix(in oklab, var(--foreground) 70%, transparent)',
  'color-mix(in oklab, var(--destructive) 70%, transparent)',
  'color-mix(in oklab, var(--foreground) 45%, transparent)',
  'color-mix(in oklab, var(--destructive) 45%, transparent)',
  'color-mix(in oklab, var(--foreground) 25%, transparent)',
  'color-mix(in oklab, var(--destructive) 25%, transparent)',
]

export function CategoryDonut({
  incomeByCategory,
  spendingByCategory,
  currency,
}: {
  incomeByCategory: [string, number][]
  spendingByCategory: [string, number][]
  currency: string
}) {
  const [mode, setMode] = useState<'spending' | 'income'>('spending')
  const slices = (mode === 'spending' ? spendingByCategory : incomeByCategory)
    .filter(([, total]) => total > 0)
    .map(([name, total]) => ({ name, value: total }))

  if (incomeByCategory.length === 0 && spendingByCategory.length === 0) {
    return null
  }

  const total = slices.reduce((sum, row) => sum + row.value, 0)
  const spendingTone = mode === 'spending'

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight">
            {mode === 'spending' ? 'Spending overview' : 'Income overview'}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm font-medium">
            By category
          </p>
        </div>
        <SegmentedControl
          value={mode}
          aria-label="Overview type"
          className="w-full sm:w-64"
          size="compact"
          options={[
            { value: 'spending', label: 'Spending' },
            { value: 'income', label: 'Income' },
          ]}
          onChange={setMode}
        />
      </div>
      {slices.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-sm">
          No {mode} recorded this month.
        </p>
      ) : (
        <div className="mt-3 grid items-center gap-6 sm:grid-cols-[14rem_minmax(0,1fr)]">
          <div className="mx-auto h-52 w-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius="58%"
                  outerRadius="88%"
                  paddingAngle={1}
                  stroke="none"
                >
                  {slices.map((row, index) => (
                    <Cell
                      key={row.name}
                      fill={PALETTE[index % PALETTE.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [
                    `${formatMoney(Number(value))} ${currency}`,
                    mode === 'spending' ? 'Spending' : 'Income',
                  ]}
                  contentStyle={{ borderRadius: 0 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="min-w-0">
            {slices.map((row, index) => (
              <li key={row.name} className="border-b py-3">
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0"
                      style={{ background: PALETTE[index % PALETTE.length] }}
                    />
                    <span className="min-w-0 truncate">{row.name}</span>
                  </span>
                  <span
                    className={`shrink-0 text-right tabular-nums ${
                      spendingTone ? 'text-destructive' : 'text-income'
                    }`}
                  >
                    {formatMoney(spendingTone ? -row.value : row.value)}{' '}
                    {currency}
                    <span className="text-muted-foreground ml-2 text-xs">
                      {total === 0
                        ? '0%'
                        : `${Math.round((row.value / total) * 100)}%`}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
