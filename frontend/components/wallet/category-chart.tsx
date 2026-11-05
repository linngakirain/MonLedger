import { formatMoney } from '@/lib/format'

export function CategoryChart({
  categories,
  largestCategory,
  currency,
  title = 'Categories',
}: {
  categories: [string, number][]
  largestCategory: number
  currency: string
  title?: string | null
}) {
  if (categories.length === 0) {
    return null
  }
  return (
    <>
      {title != null && title !== '' ? (
        <h2 className="text-sm font-medium">{title}</h2>
      ) : null}
      <ul className={title != null && title !== '' ? 'mt-3' : undefined}>
        {categories.map(([name, total]) => (
          <li key={name} className="border-b py-3">
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="min-w-0 truncate">{name}</span>
              <span
                className={`shrink-0 text-right tabular-nums ${
                  total < 0 ? 'text-destructive' : 'text-income'
                }`}
              >
                {formatMoney(total)} {currency}
              </span>
            </div>
            <div className="bg-muted mt-2 h-1.5 w-full">
              <div
                className={`h-1.5 ${
                  total < 0 ? 'bg-destructive' : 'bg-income'
                }`}
                style={{
                  width: `${
                    largestCategory === 0
                      ? 0
                      : (Math.abs(total) / largestCategory) * 100
                  }%`,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
