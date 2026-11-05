'use client'

import { useEffect, useState } from 'react'
import { signOut as endSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import type { Transaction, Wallet } from '@monledger/shared/schema/index'
import { AccountHeader } from '@/components/account-header'
import { FormError } from '@/components/ui/form-error'
import { MonthPanel } from '@/components/wallet/month-panel'
import { apiFetch } from '@/lib/api'
import { transactionAmount } from '@/lib/format'

export function Summary() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [displayCurrency, setDisplayCurrency] = useState('HKD')
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [ledger, setLedger] = useState<Transaction[]>([])
  const [month, setMonth] = useState('')
  const [monthView, setMonthView] = useState<{
    currency: string
    ledger: Transaction[]
    wallets: Wallet[]
    rows: Transaction[]
    failed: boolean
  } | null>(null)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const now = new Date()
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    setMonth(local.toISOString().slice(0, 7))
  }, [])

  useEffect(() => {
    let cancelled = false
    async function loadSession() {
      try {
        const response = await apiFetch('/auth/session', {
          credentials: 'include',
        })
        if (!response.ok) {
          router.replace('/')
          return
        }
        const body = (await response.json()) as {
          username: string
          displayCurrency: string
        }
        if (cancelled) {
          return
        }
        setUsername(body.username)
        setDisplayCurrency(body.displayCurrency || 'HKD')
        const [walletResponse, transactionResponse] = await Promise.all([
          apiFetch('/wallets', { credentials: 'include' }),
          apiFetch('/transactions?all=1', { credentials: 'include' }),
        ])
        if (
          walletResponse.status === 403 ||
          transactionResponse.status === 403
        ) {
          router.replace('/')
          return
        }
        if (!walletResponse.ok || !transactionResponse.ok) {
          setFormError('Something went wrong. Try again.')
          setReady(true)
          return
        }
        if (cancelled) {
          return
        }
        setWallets((await walletResponse.json()) as Wallet[])
        setLedger((await transactionResponse.json()) as Transaction[])
        setReady(true)
      } catch {
        if (!cancelled) {
          setFormError('The server could not be reached.')
          setReady(true)
        }
      }
    }
    void loadSession()
    return () => {
      cancelled = true
    }
  }, [router])

  useEffect(() => {
    let cancelled = false
    async function convertMonth() {
      const rows = ledger.map((transaction) => ({ ...transaction }))
      const pending: number[] = []
      const items: { amount: number; from: string; to: string }[] = []
      ledger.forEach((transaction, index) => {
        const from =
          wallets.find((item) => item.walletId === transaction.walletId)
            ?.currency || 'HKD'
        if (from === displayCurrency) {
          return
        }
        pending.push(index)
        items.push({
          amount: transactionAmount(transaction),
          from,
          to: displayCurrency,
        })
      })
      if (items.length === 0) {
        if (!cancelled) {
          setMonthView({
            currency: displayCurrency,
            ledger,
            wallets,
            rows,
            failed: false,
          })
        }
        return
      }
      try {
        let amounts: (number | null)[] = []
        for (let start = 0; start < items.length; start += 5000) {
          const response = await apiFetch('/rates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ items: items.slice(start, start + 5000) }),
          })
          if (!response.ok) {
            throw new Error('rates')
          }
          const body = (await response.json()) as { amounts: (number | null)[] }
          amounts = amounts.concat(body.amounts)
        }
        const failed = pending.some((index, itemIndex) => {
          const amount = amounts[itemIndex]
          if (amount == null) {
            return true
          }
          rows[index] = {
            ...rows[index],
            debit: amount > 0 ? amount : 0,
            credit: amount < 0 ? -amount : 0,
          }
          return false
        })
        if (cancelled) {
          return
        }
        if (failed) {
          setMonthView({
            currency: displayCurrency,
            ledger,
            wallets,
            rows: [],
            failed: true,
          })
          return
        }
        setMonthView({
          currency: displayCurrency,
          ledger,
          wallets,
          rows,
          failed: false,
        })
      } catch {
        if (!cancelled) {
          setMonthView({
            currency: displayCurrency,
            ledger,
            wallets,
            rows: [],
            failed: true,
          })
        }
      }
    }
    void convertMonth()
    return () => {
      cancelled = true
    }
  }, [ledger, wallets, displayCurrency])

  async function signOut() {
    setSubmitting(true)
    try {
      await endSession({ redirect: false })
      router.replace('/')
    } catch {
      setFormError('Could not sign out.')
    } finally {
      setSubmitting(false)
    }
  }

  const shownMonth =
    monthView != null &&
    monthView.currency === displayCurrency &&
    monthView.ledger === ledger &&
    monthView.wallets === wallets
      ? monthView
      : null

  if (!ready) {
    return (
      <main className="text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
        Loading
      </main>
    )
  }

  return (
    <main className="flex min-h-dvh flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <AccountHeader
        username={username}
        submitting={submitting}
        onSignOut={signOut}
      />
      <section className="bg-card mx-auto w-full min-w-0 max-w-6xl flex-1 px-5 py-6">
        <h1 className="text-base font-bold tracking-tight">Summary</h1>
        <p className="text-muted-foreground mt-1 text-sm font-medium">
          Income, spending, and trends
        </p>
        <FormError message={formError} className="mt-4" />
        {month === '' || shownMonth == null ? null : shownMonth.failed ? (
          <p className="text-muted-foreground mt-6 text-sm">
            Exchange rates are unavailable.
          </p>
        ) : (
          <div className="mt-6">
            <MonthPanel
              transactions={shownMonth.rows}
              month={month}
              onMonth={setMonth}
              currency={displayCurrency}
              layout="summary"
            />
          </div>
        )}
      </section>
    </main>
  )
}
