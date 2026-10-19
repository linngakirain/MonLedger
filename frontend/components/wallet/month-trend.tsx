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
import { formatMoney } from '@/lib/format'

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
  month,
  onSelect,
  currency,
  onEarlier,
  onLater,
  laterDisabled,
}: {
  trend: {
    key: string
    label: string
    inflow: number
    outflow: number
  }[]
  month: string
  onSelect: (month: string) => void
  currency: string
  onEarlier: () => void
  onLater: () => void
  laterDisabled: boolean
}) {
  if (trend.length === 0) {
    return null
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Recent months</h2>
        <div className="flex items-center">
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
      </div>
      <p className="mt-2 flex gap-4 text-xs tracking-[0.14em] uppercase">
        <span>In</span>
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
              fill="var(--foreground)"
              radius={0}
              barSize={8}
            >
              {trend.map((row) => (
                <Cell key={row.key} opacity={row.key === month ? 1 : 0.35} />
              ))}
            </Bar>
            <Bar
              dataKey="outflow"
              fill="var(--destructive)"
              radius={0}
              barSize={8}
            >
              {trend.map((row) => (
                <Cell key={row.key} opacity={row.key === month ? 1 : 0.35} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}
