'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AccountSettingsDialog } from '@/components/account-settings-dialog'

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
  const [accountOpen, setAccountOpen] = useState(false)
  const onHome = pathname === '/home' || pathname.startsWith('/wallets')
  const onSummary = pathname === '/summary'
  const onGoals = pathname === '/goals'
  const onAssistant = pathname === '/assistant'
  const onSettings = pathname === '/settings'
  const currentClass = (current: boolean) =>
    current ? 'font-medium' : 'text-primary-foreground/35'
  const navLinkClass = (current: boolean) =>
    `hidden min-h-11 items-center gap-1.5 px-2 text-sm underline-offset-4 transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:underline lg:inline-flex ${currentClass(current)}`
  return (
    <>
      <header className="bg-primary text-primary-foreground sticky top-0 z-30 flex items-center justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4">
        <div className="flex min-w-0 items-center gap-2 lg:gap-3">
          <Link
            href="/home"
            className="shrink-0 text-xs font-medium tracking-[0.18em] uppercase"
          >
            MonLedger
          </Link>
          <Link
            href="/home"
            aria-current={onHome ? 'page' : undefined}
            className={navLinkClass(onHome)}
          >
            <HomeIcon />
            Home
          </Link>
          <Link
            href="/summary"
            aria-current={onSummary ? 'page' : undefined}
            className={navLinkClass(onSummary)}
          >
            <SummaryIcon />
            Summary
          </Link>
          <Link
            href="/goals"
            aria-current={onGoals ? 'page' : undefined}
            className={navLinkClass(onGoals)}
          >
            <GoalsIcon />
            Goals
          </Link>
          <Link
            href="/assistant"
            aria-current={onAssistant ? 'page' : undefined}
            className={navLinkClass(onAssistant)}
          >
            <AssistantIcon />
            Assistant
          </Link>
          <Link
            href="/settings"
            aria-current={onSettings ? 'page' : undefined}
            className={navLinkClass(onSettings)}
          >
            <SettingsIcon />
            Settings
          </Link>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative min-w-0">
            <button
              type="button"
              title="User account settings"
              aria-expanded={accountOpen}
              aria-haspopup="dialog"
              className="bg-primary-foreground/15 hover:bg-primary-foreground/25 text-primary-foreground min-w-0 truncate px-3 py-2 text-sm font-medium"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => setAccountOpen((open) => !open)}
            >
              {username}
            </button>
            <AccountSettingsDialog
              open={accountOpen}
              username={username}
              onClose={() => setAccountOpen(false)}
            />
          </div>
          <button
            type="button"
            className="border-primary-foreground/40 text-primary-foreground hover:bg-primary-foreground/10 inline-flex shrink-0 items-center border px-3 py-2 text-sm font-medium whitespace-nowrap"
            disabled={submitting}
            onClick={onSignOut}
          >
            Sign out
          </button>
        </div>
      </header>
      <nav className="bg-card fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="grid grid-cols-5">
          <Link
            href="/home"
            aria-current={onHome ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight ${onHome ? 'text-primary font-medium' : 'text-muted-foreground/50'}`}
          >
            <HomeIcon />
            Home
          </Link>
          <Link
            href="/summary"
            aria-current={onSummary ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight ${onSummary ? 'text-primary font-medium' : 'text-muted-foreground/50'}`}
          >
            <SummaryIcon />
            Summary
          </Link>
          <Link
            href="/goals"
            aria-current={onGoals ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight ${onGoals ? 'text-primary font-medium' : 'text-muted-foreground/50'}`}
          >
            <GoalsIcon />
            Goals
          </Link>
          <Link
            href="/assistant"
            aria-current={onAssistant ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight ${onAssistant ? 'text-primary font-medium' : 'text-muted-foreground/50'}`}
          >
            <AssistantIcon />
            Assistant
          </Link>
          <Link
            href="/settings"
            aria-current={onSettings ? 'page' : undefined}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight ${onSettings ? 'text-primary font-medium' : 'text-muted-foreground/50'}`}
          >
            <SettingsIcon />
            Settings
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

function SettingsIcon() {
  return (
    <Icon>
      <path d="M3 4.5h10M3 8h10M3 11.5h10" />
      <circle cx="6" cy="4.5" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="10" cy="8" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="6.5" cy="11.5" r="1.25" fill="currentColor" stroke="none" />
    </Icon>
  )
}
