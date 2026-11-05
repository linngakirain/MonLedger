'use client'

import { cn } from '@/lib/utils'

export type SegmentOption<T extends string> = {
  value: T
  label: string
  id?: string
}

type SegmentedControlProps<T extends string> = {
  value: T
  options:
    | readonly [SegmentOption<T>, SegmentOption<T>]
    | readonly [SegmentOption<T>, SegmentOption<T>, SegmentOption<T>]
  onChange: (value: T) => void
  /** ledger: left expense tone, right income tone; neutral: shared selected fill */
  variant?: 'ledger' | 'neutral'
  /** group for form toggles; tablist for mode tabs */
  role?: 'group' | 'tablist'
  'aria-label'?: string
  className?: string
  size?: 'default' | 'compact'
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  variant = 'ledger',
  role = 'group',
  'aria-label': ariaLabel,
  className,
  size = 'default',
}: SegmentedControlProps<T>) {
  const index = options.findIndex((option) => option.value === value)
  const selectedIndex = index < 0 ? 0 : index
  const isTablist = role === 'tablist'
  const count = options.length
  const highlightClass =
    variant === 'ledger'
      ? selectedIndex === 0
        ? 'bg-destructive/10'
        : 'bg-income/10'
      : 'bg-foreground'

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={cn(
        'border-input relative grid border',
        count === 3 ? 'grid-cols-3' : 'grid-cols-2',
        size === 'compact' ? 'h-10' : 'h-12 lg:h-10',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 transition-transform duration-200 ease-out',
          count === 3 ? 'w-1/3' : 'w-1/2',
          highlightClass,
        )}
        style={{ transform: `translateX(${selectedIndex * 100}%)` }}
      />
      {options.map((option, optionIndex) => {
        const active = option.value === value
        const labelClass =
          variant === 'ledger'
            ? active
              ? optionIndex === 0
                ? 'text-destructive font-medium'
                : 'text-income font-medium'
              : 'text-foreground'
            : active
              ? 'text-background font-medium'
              : 'text-muted-foreground'

        return (
          <button
            key={option.value}
            id={option.id}
            type="button"
            role={isTablist ? 'tab' : undefined}
            aria-selected={isTablist ? active : undefined}
            aria-pressed={!isTablist ? active : undefined}
            className={cn(
              'relative z-10 h-full text-base transition-colors duration-200 lg:text-sm',
              optionIndex > 0 ? 'border-input border-l' : null,
              labelClass,
            )}
            onClick={() => {
              if (option.value !== value) {
                onChange(option.value)
              }
            }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
