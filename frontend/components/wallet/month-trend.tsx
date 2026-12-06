'use client'

import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { formatMoney } from '@/lib/format'
import type { PeriodGrain, TrendPoint } from '@/components/wallet/month'

function Arrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {direction === 'left' ? (
        <path d="M10 3.5L5.5 8 10 12.5" />
      ) : (
        <path d="M6 3.5L10.5 8 6 12.5" />
      )}
    </svg>
  )
}

export function MonthTrend({
  trend,
  selectedKey,
  grain,
  onGrain,
  title,
  onSelect,
  currency,
  onEarlier,
  onLater,
  laterDisabled,
  showNav,
}: {
  trend: TrendPoint[]
  selectedKey: string
  grain: PeriodGrain
  onGrain: (grain: PeriodGrain) => void
  title: string
  onSelect: (key: string) => void
  currency: string
  onEarlier: () => void
  onLater: () => void
  laterDisabled: boolean
  showNav: boolean
}) {
  if (trend.length === 0) {
    return null
  }
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight">{title}</h2>
          <p className="text-muted-foreground mt-1 text-sm font-medium">
            Income and spending
          </p>
        </div>
        <SegmentedControl
          value={grain}
          variant="neutral"
          size="compact"
          className="w-full sm:w-72"
          aria-label="Chart period"
          options={[
            { value: 'months', label: 'Months' },
            { value: 'weeks', label: 'Weeks' },
            { value: 'days', label: 'Days' },
          ]}
          onChange={onGrain}
        />
      </div>
      {showNav ? (
        <div className="mt-2 flex items-center justify-end">
          <button
            type="button"
            aria-label="Earlier"
            className="inline-flex size-11 cursor-pointer items-center justify-center"
            onClick={onEarlier}
          >
            <Arrow direction="left" />
          </button>
          <button
            type="button"
            aria-label="Later"
            className="inline-flex size-11 cursor-pointer items-center justify-center disabled:opacity-40"
            disabled={laterDisabled}
            onClick={onLater}
          >
            <Arrow direction="right" />
          </button>
        </div>
      ) : null}
      <p className="mt-2 flex gap-4 text-xs tracking-[0.14em] uppercase">
        <span className="text-income">In</span>
        <span className="text-destructive">Out</span>
      </p>
      <div className="mt-3 h-44 w-full touch-pan-y">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={trend}
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            onClick={(state) => {
              const raw = state.activeTooltipIndex
              const index =
                typeof raw === 'number'
                  ? raw
                  : typeof raw === 'string' && /^\d+$/.test(raw)
                    ? Number(raw)
                    : -1
              const item = trend[index]
              if (item != null) {
                onSelect(item.key)
              }
            }}
          >
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12 }}
            />
            <YAxis hide />
            <Tooltip
              cursor={false}
              wrapperStyle={{ pointerEvents: 'none' }}
              contentStyle={{ borderRadius: 0 }}
              formatter={(value, name) => [
                `${formatMoney(Number(value))} ${currency}`,
                name === 'inflow' ? 'In' : 'Out',
              ]}
            />
            <Bar
              dataKey="inflow"
              fill="var(--income)"
              radius={0}
              barSize={8}
              minPointSize={6}
              cursor="pointer"
            >
              {trend.map((row) => (
                <Cell
                  key={row.key}
                  opacity={row.key === selectedKey ? 1 : 0.35}
                  cursor="pointer"
                  onClick={() => onSelect(row.key)}
                />
              ))}
            </Bar>
            <Bar
              dataKey="outflow"
              fill="var(--destructive)"
              radius={0}
              barSize={8}
              minPointSize={6}
              cursor="pointer"
            >
              {trend.map((row) => (
                <Cell
                  key={row.key}
                  opacity={row.key === selectedKey ? 1 : 0.35}
                  cursor="pointer"
                  onClick={() => onSelect(row.key)}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}
