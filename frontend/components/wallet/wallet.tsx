'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Transaction, Wallet } from '@monledger/shared/schema/index'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { apiUrl } from '@/lib/api'
import { formatMoney, transactionAmount } from '@/lib/format'
import { CategoryChart } from '@/components/wallet/category-chart'
import { monthTrend, summarizeMonth } from '@/components/wallet/month'
import { MonthTrend } from '@/components/wallet/month-trend'
import { TransactionList } from '@/components/wallet/transaction-list'

function toInputTime(ts: string) {
  if (!/^\d{12}$/.test(ts)) {
    return ''
  }
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}`
}

export function WalletHistory({ walletId }: { walletId: string }) {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [missing, setMissing] = useState(false)
  const [username, setUsername] = useState('')
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [draftName, setDraftName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [month, setMonth] = useState('')
  const [direction, setDirection] = useState<'in' | 'out'>('out')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [remark, setRemark] = useState('')
  const [ts, setTs] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingTransactionId, setEditingTransactionId] = useState<
    number | null
  >(null)

  async function loadWallet() {
    if (!/^\d+$/.test(walletId)) {
      setMissing(true)
      return
    }
    const [walletResponse, transactionResponse] = await Promise.all([
      fetch(apiUrl('/wallets'), { credentials: 'include' }),
      fetch(apiUrl(`/transactions?walletId=${walletId}`), {
        credentials: 'include',
      }),
    ])
    if (walletResponse.status === 403 || transactionResponse.status === 403) {
      router.replace('/')
      return
    }
    if (transactionResponse.status === 404) {
      setMissing(true)
      return
    }
    if (!walletResponse.ok || !transactionResponse.ok) {
      setFormError('Something went wrong. Try again.')
      return
    }
    const wallets = (await walletResponse.json()) as Wallet[]
    const current = wallets.find((item) => String(item.walletId) === walletId)
    if (current == null) {
      setMissing(true)
      return
    }
    setWallet(current)
    setDraftName(current.name)
    setTransactions((await transactionResponse.json()) as Transaction[])
    setMissing(false)
  }

  useEffect(() => {
    const now = new Date()
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    setMonth(local.toISOString().slice(0, 7))
  }, [])

  useEffect(() => {
    let cancelled = false
    async function loadSession() {
      try {
        const response = await fetch(apiUrl('/auth/session'), {
          credentials: 'include',
        })
        if (!response.ok) {
          router.replace('/')
          return
        }
        const body = (await response.json()) as { username: string }
        if (cancelled) {
          return
        }
        setUsername(body.username)
        await loadWallet()
        if (!cancelled) {
          setReady(true)
        }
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
  }, [router, walletId])

  function beginEdit(transaction: Transaction) {
    setFormError('')
    setEditingId(transaction.entryId)
    setEditingTransactionId(transaction.transactionId)
    setDirection(transaction.debit > 0 ? 'in' : 'out')
    setAmount(Math.abs(transactionAmount(transaction)).toFixed(2))
    setCategory(transaction.category)
    setRemark(transaction.remark)
    setTs(toInputTime(transaction.ts))
  }

  function cancelEdit() {
    setEditingId(null)
    setEditingTransactionId(null)
    setAmount('')
    setRemark('')
    setFormError('')
  }

  async function onSave(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (editingId == null) {
      return
    }
    setFormError('')
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setFormError('Enter an amount greater than 0.')
      return
    }
    if (category.trim().length < 1) {
      setFormError('Enter a category.')
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl(`/transactions/${editingId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          walletId: Number(walletId),
          amount,
          direction,
          category: category.trim(),
          ts,
          remark: remark.trim(),
        }),
      })
      if (response.status === 400) {
        setFormError('Check the amount, time, and wallet.')
        return
      }
      if (response.status === 404) {
        setFormError('That transaction is no longer there.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      cancelEdit()
      await loadWallet()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDelete(entryId: number) {
    if (!window.confirm('Delete this transaction?')) {
      return
    }
    setFormError('')
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl(`/transactions/${entryId}`), {
        method: 'DELETE',
        credentials: 'include',
      })
      if (response.status === 404) {
        setFormError('That transaction is no longer there.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      if (editingId === entryId) {
        cancelEdit()
      }
      await loadWallet()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onRename(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draftName.trim()
    setFormError('')
    if (name.length < 1) {
      setFormError('Enter a wallet name.')
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl('/wallets'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ walletId: Number(walletId), name }),
      })
      if (response.status === 409) {
        setFormError('That wallet name is already used.')
        return
      }
      if (response.status === 404) {
        setMissing(true)
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setWallet((current) => (current == null ? current : { ...current, name }))
      setDraftName(name)
      setRenaming(false)
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDeleteWallet() {
    if (!window.confirm('Delete this wallet?')) {
      return
    }
    setFormError('')
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl(`/wallets?walletId=${walletId}`), {
        method: 'DELETE',
        credentials: 'include',
      })
      if (response.status === 409) {
        setFormError('Remove this wallet’s transactions first.')
        return
      }
      if (response.status === 404) {
        setMissing(true)
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      router.replace('/home')
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function signOut() {
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl('/auth/logout'), {
        method: 'POST',
        credentials: 'include',
      })
      if (!response.ok) {
        setFormError('Could not sign out.')
        return
      }
      router.replace('/')
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  const summary = summarizeMonth(transactions, month)
  const history = monthTrend(transactions, month)

  if (!ready) {
    return (
      <main className="text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
        Loading
      </main>
    )
  }

  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 border-b px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4">
        <Link
          href="/home"
          className="text-xs font-medium tracking-[0.18em] uppercase"
        >
          MonLedger
        </Link>
        <div className="flex min-w-0 items-center gap-4">
          <span className="text-muted-foreground max-w-[40vw] truncate text-sm">
            {username}
          </span>
          <button
            type="button"
            className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
            disabled={submitting}
            onClick={signOut}
          >
            Sign out
          </button>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline"
        >
          Home
        </Link>
        {missing || wallet == null ? (
          <p className="mt-6 text-sm">That wallet is no longer there.</p>
        ) : (
          <>
            {renaming ? (
              <form
                className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center"
                onSubmit={onRename}
              >
                <Input
                  id="rename-wallet"
                  aria-label="Wallet name"
                  value={draftName}
                  maxLength={40}
                  autoFocus
                  className="h-11 w-full text-sm font-medium sm:w-56 lg:h-9"
                  onChange={(event) => setDraftName(event.target.value)}
                />
                <Button
                  type="submit"
                  className="h-11 w-full text-base sm:w-auto lg:h-9 lg:text-sm"
                  disabled={submitting}
                >
                  Save
                </Button>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                  disabled={submitting}
                  onClick={() => {
                    setDraftName(wallet.name)
                    setFormError('')
                    setRenaming(false)
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-1">
                <h1 className="max-w-full min-w-0 truncate text-sm font-medium">
                  {wallet.name}
                </h1>
                <button
                  type="button"
                  aria-label="Rename wallet"
                  className="inline-flex size-11 cursor-pointer items-center justify-center"
                  onClick={() => {
                    setFormError('')
                    setDraftName(wallet.name)
                    setRenaming(true)
                  }}
                >
                  <svg
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                    className="size-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path d="M9.5 2.5l4 4L6 14H2v-4L9.5 2.5z" />
                  </svg>
                </button>
                {transactions.length === 0 ? (
                  <button
                    type="button"
                    className="text-destructive inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline-offset-4 hover:underline"
                    disabled={submitting}
                    onClick={onDeleteWallet}
                  >
                    Delete wallet
                  </button>
                ) : null}
              </div>
            )}
            <p className="mt-1 text-3xl font-semibold tracking-tight break-all tabular-nums sm:break-normal">
              {formatMoney(wallet.balance)}
            </p>
            <MonthTrend
              trend={history.trend}
              largestMonth={history.largestMonth}
              month={month}
              onSelect={setMonth}
            />
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="text-sm font-medium">Month</h2>
              <Input
                type="month"
                aria-label="Month"
                value={month}
                className="w-full sm:w-44"
                onChange={(event) => setMonth(event.target.value)}
              />
            </div>
            <dl className="mt-3 grid max-w-md grid-cols-2">
              <div className="min-w-0 border-b py-3 pr-4">
                <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                  In
                </dt>
                <dd className="mt-1 text-sm tabular-nums">
                  {formatMoney(summary.moneyIn)}
                </dd>
              </div>
              <div className="min-w-0 border-b py-3">
                <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                  Out
                </dt>
                <dd className="text-destructive mt-1 text-sm tabular-nums">
                  {formatMoney(-summary.moneyOut)}
                </dd>
              </div>
            </dl>
            <CategoryChart
              categories={summary.categories}
              largestCategory={summary.largestCategory}
            />
            <FormError message={formError} className="mt-4" />
            {editingId == null ? null : (
              <form
                className="mt-6 grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0"
                onSubmit={onSave}
              >
                <div className="space-y-2">
                  <span className="text-sm font-medium" id="direction-label">
                    Direction
                  </span>
                  <div
                    role="group"
                    aria-labelledby="direction-label"
                    className="border-input grid h-12 grid-cols-2 border lg:h-10"
                  >
                    <button
                      type="button"
                      aria-pressed={direction === 'out'}
                      className={`text-base lg:text-sm ${
                        direction === 'out'
                          ? 'bg-foreground text-background'
                          : 'bg-background'
                      }`}
                      onClick={() => setDirection('out')}
                    >
                      Money out
                    </button>
                    <button
                      type="button"
                      aria-pressed={direction === 'in'}
                      className={`border-input border-l text-base lg:text-sm ${
                        direction === 'in'
                          ? 'bg-foreground text-background'
                          : 'bg-background'
                      }`}
                      onClick={() => setDirection('in')}
                    >
                      Money in
                    </button>
                  </div>
                </div>
                <Field label="Category" htmlFor="category">
                  <Input
                    id="category"
                    value={category}
                    maxLength={40}
                    onChange={(event) => setCategory(event.target.value)}
                  />
                </Field>
                <Field label="Amount" htmlFor="amount">
                  <Input
                    id="amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </Field>
                <Field label="Time" htmlFor="ts">
                  <Input
                    id="ts"
                    type="datetime-local"
                    value={ts}
                    onChange={(event) => setTs(event.target.value)}
                  />
                </Field>
                <Field label="Remark" htmlFor="remark">
                  <Input
                    id="remark"
                    value={remark}
                    maxLength={80}
                    onChange={(event) => setRemark(event.target.value)}
                  />
                </Field>
                <div className="flex items-center gap-4 sm:col-span-2">
                  <Button
                    type="submit"
                    className="h-12 text-base lg:h-9 lg:text-sm"
                    disabled={submitting}
                  >
                    Save transaction
                  </Button>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                    disabled={submitting}
                    onClick={cancelEdit}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            <TransactionList
              transactions={summary.monthTransactions}
              emptyLabel={
                transactions.length === 0
                  ? 'No transactions yet.'
                  : 'No transactions this month.'
              }
              editingTransactionId={editingTransactionId}
              onEdit={beginEdit}
              onDelete={onDelete}
            />
          </>
        )}
      </section>
    </main>
  )
}
