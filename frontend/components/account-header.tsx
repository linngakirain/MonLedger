'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function AccountHeader({
  username,
  submitting,
  onSignOut,
}: {
  username: string
  submitting: boolean
  onSignOut: () => void
}) {
  const pathname = usePathname()
  const onGoals = pathname === '/goals'
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4">
      <Link
        href="/home"
        className="text-xs font-medium tracking-[0.18em] uppercase"
      >
        MonLedger
      </Link>
      <div className="flex min-w-0 items-center gap-4">
        <Link
          href="/goals"
          aria-current={onGoals ? 'page' : undefined}
          className={`shrink-0 text-sm underline-offset-4 hover:underline ${
            onGoals ? 'font-medium' : ''
          }`}
        >
          Goals
        </Link>
        <span className="text-muted-foreground max-w-[30vw] truncate text-sm sm:max-w-[40vw]">
          {username}
        </span>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium underline-offset-4 hover:underline"
          disabled={submitting}
          onClick={onSignOut}
        >
          Sign out
        </button>
      </div>
    </header>
  )
}
