import { formatMoney } from '@/lib/format'

export function CategoryChart({
  categories,
  largestCategory,
}: {
  categories: [string, number][]
  largestCategory: number
}) {
  if (categories.length === 0) {
    return null
  }
  return (
    <>
      <h2 className="mt-6 text-sm font-medium">Categories</h2>
      <ul className="mt-3 w-full">
        {categories.map(([name, total]) => (
          <li key={name} className="border-b py-3">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{name}</span>
              <span
                className={`shrink-0 text-right tabular-nums ${
                  total < 0 ? 'text-destructive' : ''
                }`}
              >
                {formatMoney(total)}
              </span>
            </div>
            <div className="bg-muted mt-2 h-2 w-full">
              <div
                className={`h-2 ${
                  total < 0 ? 'bg-destructive' : 'bg-foreground'
                }`}
                style={{
                  width: `${largestCategory === 0 ? 0 : (Math.abs(total) / largestCategory) * 100}%`,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
