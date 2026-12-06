import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Hover explanation. Always-visible notes on the page stay separate. */
export function HoverNote({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <span
      role="tooltip"
      className={cn(
        'pointer-events-none absolute z-20 hidden w-64 border border-black/15 bg-white px-3 py-2 text-xs font-normal leading-snug tracking-normal text-black normal-case shadow-sm group-hover:block group-focus-within:block',
        className,
      )}
    >
      {children}
    </span>
  )
}
