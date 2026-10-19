'use client'

import type { ReactNode } from 'react'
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
  const onHome = pathname === '/home' || pathname.startsWith('/wallets')
  const onSummary = pathname === '/summary'
  const onGoals = pathname === '/goals'
  const onAssistant = pathname === '/assistant'
  const currentClass = (current: boolean) => (current ? 'font-medium' : '')
  return (
    <>
      <header className="flex items-center justify-between gap-3 border-b px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4">
        <div className="flex shrink-0 items-center gap-4">
          <Link
            href="/home"
            className="text-xs font-medium tracking-[0.18em] uppercase"
          >
            MonLedger
          </Link>
          <Link
            href="/home"
            aria-current={onHome ? 'page' : undefined}
            className={`hidden min-h-11 items-center text-sm underline-offset-4 hover:underline lg:inline-flex ${currentClass(onHome)}`}
          >
            Home
          </Link>
          <Link
            href="/summary"
            aria-current={onSummary ? 'page' : undefined}
            className={`hidden min-h-11 items-center text-sm underline-offset-4 hover:underline lg:inline-flex ${currentClass(onSummary)}`}
          >
            Summary
          </Link>
          <Link
            href="/goals"
            aria-current={onGoals ? 'page' : undefined}
            className={`hidden min-h-11 items-center text-sm underline-offset-4 hover:underline lg:inline-flex ${currentClass(onGoals)}`}
          >
            Goals
          </Link>
          <Link
            href="/assistant"
            aria-current={onAssistant ? 'page' : undefined}
            className={`hidden min-h-11 items-center text-sm underline-offset-4 hover:underline lg:inline-flex ${currentClass(onAssistant)}`}
          >
            Assistant
          </Link>
        </div>
        <div className="flex min-w-0 items-center gap-4">
          <span className="text-muted-foreground min-w-0 truncate text-sm">
            {username}
          </span>
          <button
            type="button"
            className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium whitespace-nowrap underline-offset-4 hover:underline"
            disabled={submitting}
            onClick={onSignOut}
          >
            Sign out
          </button>
        </div>
      </header>
      <nav className="bg-background fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="grid grid-cols-4">
          <Link
            href="/home"
            aria-current={onHome ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-xs ${currentClass(onHome)}`}
          >
            <HomeIcon />
            Home
          </Link>
          <Link
            href="/summary"
            aria-current={onSummary ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-xs ${currentClass(onSummary)}`}
          >
            <SummaryIcon />
            Summary
          </Link>
          <Link
            href="/goals"
            aria-current={onGoals ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-xs ${currentClass(onGoals)}`}
          >
            <GoalsIcon />
            Goals
          </Link>
          <Link
            href="/assistant"
            aria-current={onAssistant ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-xs ${currentClass(onAssistant)}`}
          >
            <AssistantIcon />
            Assistant
          </Link>
        </div>
      </nav>
    </>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4 shrink-0"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {children}
    </svg>
  )
}

function HomeIcon() {
  return (
    <Icon>
      <path d="M2.5 7.5L8 2.5l5.5 5V13.5h-4v-4h-3v4h-4V7.5z" />
    </Icon>
  )
}

function SummaryIcon() {
  return (
    <Icon>
      <path d="M2.5 12.5V8M6.5 12.5V5M10 12.5V7.5M13.5 12.5V3.5" />
    </Icon>
  )
}

function GoalsIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2" />
    </Icon>
  )
}

function AssistantIcon() {
  return (
    <Icon>
      <path d="M2.5 3.5h11v7h-6l-3 2.5V10.5h-2v-7z" />
    </Icon>
  )
}
