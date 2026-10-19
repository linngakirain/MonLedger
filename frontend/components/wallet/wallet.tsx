'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Transaction, Wallet } from '@monledger/shared/schema/index'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { apiUrl } from '@/lib/api'
import { formatMoney, transactionAmount } from '@/lib/format'
import { MonthPanel, monthTransactions } from '@/components/wallet/month-panel'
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
  const [draftCurrency, setDraftCurrency] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [month, setMonth] = useState('')
  const [direction, setDirection] = useState<'in' | 'out'>('out')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [remark, setRemark] = useState('')
  const [ts, setTs] = useState('')
  const [formError, setFormError] = useState('')
  const [removedNote, setRemovedNote] = useState('')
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
    setDraftCurrency(current.currency)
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
    setPaymentMethod(transaction.paymentMethod)
    setRemark(transaction.remark)
    setTs(toInputTime(transaction.ts))
  }

  function cancelEdit() {
    setEditingId(null)
    setEditingTransactionId(null)
    setAmount('')
    setPaymentMethod('')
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
    if (paymentMethod.trim().length < 1) {
      setFormError('Enter a payment method.')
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
          paymentMethod: paymentMethod.trim(),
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
    setRemovedNote('')
    if (name.length < 1) {
      setFormError('Enter a wallet name.')
      return
    }
    if (!/^[A-Za-z]{3}$/.test(draftCurrency)) {
      setFormError('Enter a 3-letter currency.')
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl('/wallets'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          walletId: Number(walletId),
          name,
          currency: draftCurrency.trim().toUpperCase(),
        }),
      })
      if (response.status === 404) {
        setMissing(true)
        return
      }
      if (response.status === 503) {
        setFormError('Exchange rates are unavailable.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      const body = (await response.json()) as { removed?: number }
      setRenaming(false)
      await loadWallet()
      if (body.removed != null && body.removed > 0) {
        setRemovedNote(
          body.removed === 1
            ? '1 transaction was below 0.01 in the new currency and was removed.'
            : `${body.removed} transactions were below 0.01 in the new currency and were removed.`,
        )
      }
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
      await endSession({ redirect: false })
      router.replace('/')
    } catch {
      setFormError('Could not sign out.')
    } finally {
      setSubmitting(false)
    }
  }

  const postedThisMonth = monthTransactions(transactions, month)

  if (!ready) {
    return (
      <main className="text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
        Loading
      </main>
    )
  }

  return (
    <main className="flex min-h-dvh flex-col">
      <AccountHeader
        username={username}
        submitting={submitting}
        onSignOut={signOut}
      />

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
                <Input
                  id="wallet-currency"
                  aria-label="Currency"
                  value={draftCurrency}
                  maxLength={3}
                  autoCapitalize="characters"
                  className="h-11 w-full sm:w-28 lg:h-9"
                  onChange={(event) => setDraftCurrency(event.target.value)}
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
                    setDraftCurrency(wallet.currency)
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
                  {wallet.name}{' '}
                  <span className="text-muted-foreground font-normal">
                    {wallet.currency}
                  </span>
                </h1>
                <button
                  type="button"
                  aria-label="Rename wallet"
                  className="inline-flex size-11 cursor-pointer items-center justify-center"
                  onClick={() => {
                    setFormError('')
                    setDraftName(wallet.name)
                    setDraftCurrency(wallet.currency)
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
              {formatMoney(wallet.balance)} {wallet.currency}
            </p>
            {removedNote === '' ? null : (
              <p className="text-muted-foreground mt-2 text-sm">
                {removedNote}
              </p>
            )}
            <MonthPanel
              transactions={transactions}
              month={month}
              onMonth={setMonth}
              currency={wallet.currency}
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
                <Field label="Payment method" htmlFor="payment-method">
                  <Input
                    id="payment-method"
                    value={paymentMethod}
                    maxLength={40}
                    onChange={(event) => setPaymentMethod(event.target.value)}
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
              transactions={postedThisMonth}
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
