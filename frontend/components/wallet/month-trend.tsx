'use client'

import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatMoney } from '@/lib/format'

export function MonthTrend({
  trend,
  month,
  onSelect,
  currency,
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
}) {
  if (trend.length === 0) {
    return null
  }
  return (
    <>
      <h2 className="mt-6 text-sm font-medium first:mt-0">Recent months</h2>
      <p className="mt-2 flex gap-4 text-xs tracking-[0.14em] uppercase">
        <span>In</span>
        <span className="text-destructive">Out</span>
      </p>
      <div className="mt-3 h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={trend}
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            onClick={(state) => {
              const label = state.activeLabel
              const item = trend.find((row) => row.label === label)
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
            />
            <Bar
              dataKey="outflow"
              fill="var(--destructive)"
              radius={0}
              barSize={8}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-muted-foreground mt-1 text-xs">
        {trend.find((item) => item.key === month)?.label ?? month} selected.
        Choose a bar to change month.
      </p>
    </>
  )
}
