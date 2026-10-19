import { formatMoney } from '@/lib/format'

export function MonthTrend({
  trend,
  largestMonth,
  month,
  onSelect,
}: {
  trend: {
    key: string
    label: string
    inflow: number
    outflow: number
  }[]
  largestMonth: number
  month: string
  onSelect: (month: string) => void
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
      <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <div className="flex min-w-[18rem] items-end gap-1 sm:min-w-0 sm:gap-2">
          {trend.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={item.key === month}
              aria-label={`${item.label}, in ${formatMoney(item.inflow)}, out ${formatMoney(item.outflow)}`}
              className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col items-center"
              onClick={() => onSelect(item.key)}
            >
              <span className="flex h-28 w-full items-end justify-center gap-1 sm:h-32">
                <span
                  className="bg-foreground w-2"
                  style={{
                    height: `${largestMonth === 0 ? 0 : (item.inflow / largestMonth) * 100}%`,
                  }}
                />
                <span
                  className="bg-destructive w-2"
                  style={{
                    height: `${largestMonth === 0 ? 0 : (item.outflow / largestMonth) * 100}%`,
                  }}
                />
              </span>
              <span
                className={`mt-2 text-xs ${
                  item.key === month ? 'font-medium' : 'text-muted-foreground'
                }`}
              >
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
