'use client'

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type MouseEvent,
  type SubmitEvent,
} from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Transaction, Wallet } from '@monledger/shared/schema/index'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { apiUrl } from '@/lib/api'
import { MonthPanel } from '@/components/wallet/month-panel'
import { formatMoney, formatTime, transactionAmount } from '@/lib/format'

function nowLocal() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function toInputTime(ts: string) {
  if (!/^\d{12}$/.test(ts)) {
    return ''
  }
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}`
}

export function Home() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [ledger, setLedger] = useState<Transaction[]>([])
  const [month, setMonth] = useState('')
  const [walletName, setWalletName] = useState('')
  const [walletId, setWalletId] = useState('')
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
  const [menu, setMenu] = useState<{
    x: number
    y: number
    transaction: Transaction
  } | null>(null)
  const longPressTimer = useRef<number | null>(null)

  function openMenu(transaction: Transaction, x: number, y: number) {
    const width = 160
    const height = 96
    setMenu({
      transaction,
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
    })
  }

  function clearLongPress() {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }

  function onRecordContextMenu(
    transaction: Transaction,
    event: MouseEvent<HTMLElement>,
  ) {
    event.preventDefault()
    openMenu(transaction, event.clientX, event.clientY)
  }

  function onRecordPointerDown(
    transaction: Transaction,
    event: PointerEvent<HTMLElement>,
  ) {
    if (event.pointerType === 'mouse') {
      return
    }
    clearLongPress()
    const x = event.clientX
    const y = event.clientY
    longPressTimer.current = window.setTimeout(() => {
      openMenu(transaction, x, y)
    }, 500)
  }

  async function loadLedger() {
    const [walletResponse, transactionResponse] = await Promise.all([
      fetch(apiUrl('/wallets'), { credentials: 'include' }),
      fetch(apiUrl('/transactions?all=1'), { credentials: 'include' }),
    ])
    if (walletResponse.status === 403 || transactionResponse.status === 403) {
      router.replace('/')
      return
    }
    if (!walletResponse.ok || !transactionResponse.ok) {
      setFormError('Something went wrong. Try again.')
      return
    }
    const nextWallets = (await walletResponse.json()) as Wallet[]
    setWallets(nextWallets)
    setLedger((await transactionResponse.json()) as Transaction[])
    setWalletId((current) => current || String(nextWallets[0]?.walletId ?? ''))
  }

  useEffect(() => {
    if (menu == null) {
      return
    }
    function close() {
      setMenu(null)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(null)
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  useEffect(() => {
    return () => {
      clearLongPress()
    }
  }, [])

  useEffect(() => {
    const now = new Date()
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    setMonth(local.toISOString().slice(0, 7))
  }, [])

  useEffect(() => {
    setTs((current) => current || nowLocal())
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
        await loadLedger()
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
  }, [router])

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

  async function onCreateWallet(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = walletName.trim()
    setFormError('')
    if (name.length < 1) {
      setFormError('Enter a wallet name.')
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(apiUrl('/wallets'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name }),
      })
      if (response.status === 409) {
        setFormError('That wallet name is already used.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setWalletName('')
      await loadLedger()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  function beginEdit(transaction: Transaction) {
    const wallet = wallets.find((item) => item.name === transaction.account)
    if (wallet == null) {
      setFormError('That wallet is no longer available.')
      return
    }
    setFormError('')
    setEditingId(transaction.entryId)
    setEditingTransactionId(transaction.transactionId)
    setWalletId(String(wallet.walletId))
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

  async function onSubmitTransaction(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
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
      const response = await fetch(
        apiUrl(
          editingId == null ? '/transactions' : `/transactions/${editingId}`,
        ),
        {
          method: editingId == null ? 'POST' : 'PATCH',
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
        },
      )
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
      setEditingId(null)
      setEditingTransactionId(null)
      setAmount('')
      setRemark('')
      await loadLedger()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDeleteTransaction(entryId: number) {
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
        setEditingId(null)
        setEditingTransactionId(null)
        setAmount('')
        setRemark('')
      }
      await loadLedger()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  const balance = wallets.reduce((sum, wallet) => sum + wallet.balance, 0)
  const transactions = ledger.slice(0, 50)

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
        <p className="text-xs font-medium tracking-[0.18em] uppercase">
          MonLedger
        </p>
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

      <div className="mx-auto grid w-full max-w-6xl flex-1 lg:grid-cols-[18rem_1fr]">
        <aside className="border-b px-5 py-6 lg:border-r lg:border-b-0">
          <p className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
            Balance
          </p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
            {formatMoney(balance)}
          </p>

          <h1 className="mt-8 text-sm font-medium">Wallets</h1>
          {wallets.length === 0 ? (
            <p className="text-muted-foreground mt-3 text-sm leading-6">
              Add a wallet to start recording money.
            </p>
          ) : (
            <ul className="mt-3">
              {wallets.map((wallet) => (
                <li key={wallet.walletId} className="border-b">
                  <Link
                    href={`/wallets/${wallet.walletId}`}
                    className="flex min-h-11 items-baseline justify-between gap-3 py-3"
                  >
                    <span className="text-sm underline-offset-4 hover:underline">
                      {wallet.name}
                    </span>
                    <span className="shrink-0 text-right text-sm tabular-nums">
                      {formatMoney(wallet.balance)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <form className="mt-6 space-y-3" onSubmit={onCreateWallet}>
            <Field label="Wallet name" htmlFor="wallet-name">
              <Input
                id="wallet-name"
                value={walletName}
                maxLength={40}
                onChange={(event) => setWalletName(event.target.value)}
              />
            </Field>
            <Button
              type="submit"
              className="h-12 w-full text-base lg:h-9 lg:text-sm"
              disabled={submitting}
            >
              Add wallet
            </Button>
          </form>
        </aside>

        <section className="min-w-0 px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <MonthPanel transactions={ledger} month={month} onMonth={setMonth} />
          <h2 className="mt-8 text-sm font-medium">Transactions</h2>
          {wallets.length === 0 ? null : (
            <form
              className="mt-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0"
              onSubmit={onSubmitTransaction}
            >
              <Field label="Wallet" htmlFor="wallet">
                <Select
                  id="wallet"
                  value={walletId}
                  onChange={(event) => setWalletId(event.target.value)}
                >
                  {wallets.map((wallet) => (
                    <option key={wallet.walletId} value={wallet.walletId}>
                      {wallet.name}
                    </option>
                  ))}
                </Select>
              </Field>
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
                  {editingId == null ? 'Add transaction' : 'Save transaction'}
                </Button>
                {editingId == null ? null : (
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                    disabled={submitting}
                    onClick={cancelEdit}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          <FormError message={formError} className="mt-4" />

          {transactions.length === 0 ? (
            <p className="text-muted-foreground mt-6 text-sm">
              No transactions yet.
            </p>
          ) : (
            <>
              <ul className="mt-6 md:hidden">
                {transactions.map((transaction) => {
                  const amount = transactionAmount(transaction)
                  return (
                    <li
                      key={transaction.transactionId}
                      className={`border-b py-3 ${
                        editingTransactionId === transaction.transactionId ||
                        menu?.transaction.transactionId ===
                          transaction.transactionId
                          ? 'bg-muted'
                          : ''
                      }`}
                      onContextMenu={(event) =>
                        onRecordContextMenu(transaction, event)
                      }
                      onPointerDown={(event) =>
                        onRecordPointerDown(transaction, event)
                      }
                      onPointerUp={clearLongPress}
                      onPointerLeave={clearLongPress}
                      onPointerCancel={clearLongPress}
                    >
                      <p className="flex items-baseline justify-between gap-8 text-sm">
                        <span className="flex min-w-0 items-baseline gap-8">
                          <span className="shrink-0 tabular-nums whitespace-nowrap">
                            {formatTime(transaction.ts)}
                          </span>
                          <span className="min-w-0 truncate">
                            {transaction.account}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-right tabular-nums ${
                            amount < 0 ? 'text-destructive' : ''
                          }`}
                        >
                          {formatMoney(amount)}
                        </span>
                      </p>
                      <p className="mt-1 text-sm">{transaction.category}</p>
                      {transaction.remark ? (
                        <p className="text-muted-foreground mt-1 text-sm">
                          {transaction.remark}
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              <div className="mt-6 hidden overflow-x-auto md:block">
                <table className="w-full table-fixed border-collapse text-left text-sm">
                  <thead className="text-muted-foreground border-b text-xs uppercase">
                    <tr>
                      <th className="w-[24%] py-2 pr-4 text-left font-medium">
                        Time
                      </th>
                      <th className="w-[22%] py-2 pr-4 text-left font-medium">
                        Wallet
                      </th>
                      <th className="w-36 py-2 pr-2 text-left font-medium">
                        Category
                      </th>
                      <th className="w-52 py-2 pr-16 text-right font-medium">
                        Amount
                      </th>
                      <th className="py-2 pl-8 text-left font-medium">
                        Remark
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((transaction) => {
                      const amount = transactionAmount(transaction)
                      const selected =
                        editingTransactionId === transaction.transactionId ||
                        menu?.transaction.transactionId ===
                          transaction.transactionId
                      return (
                        <tr
                          key={transaction.transactionId}
                          className="border-b"
                          onContextMenu={(event) =>
                            onRecordContextMenu(transaction, event)
                          }
                          onPointerDown={(event) =>
                            onRecordPointerDown(transaction, event)
                          }
                          onPointerUp={clearLongPress}
                          onPointerLeave={clearLongPress}
                          onPointerCancel={clearLongPress}
                        >
                          <td
                            className={`py-3 pr-4 text-left tabular-nums ${selected ? 'bg-muted' : ''}`}
                          >
                            {formatTime(transaction.ts)}
                          </td>
                          <td
                            className={`truncate py-3 pr-4 text-left ${selected ? 'bg-muted' : ''}`}
                          >
                            {transaction.account}
                          </td>
                          <td
                            className={`w-36 truncate py-3 pr-2 text-left ${selected ? 'bg-muted' : ''}`}
                          >
                            {transaction.category}
                          </td>
                          <td
                            className={`w-52 py-3 pr-16 text-right tabular-nums ${
                              selected ? 'bg-muted' : ''
                            } ${amount < 0 ? 'text-destructive' : ''}`}
                          >
                            {formatMoney(amount)}
                          </td>
                          <td
                            className={`truncate py-3 pl-8 text-left ${selected ? 'bg-muted' : ''}`}
                          >
                            {transaction.remark}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
      {menu == null ? null : (
        <div
          role="menu"
          className="bg-background fixed z-50 min-w-40 border py-1 shadow-md"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <button
            type="button"
            role="menuitem"
            className="hover:bg-muted block min-h-11 w-full px-3 text-left text-sm"
            onClick={() => {
              beginEdit(menu.transaction)
              setMenu(null)
            }}
          >
            Edit
          </button>
          <button
            type="button"
            role="menuitem"
            className="text-destructive hover:bg-muted block min-h-11 w-full px-3 text-left text-sm"
            onClick={() => {
              const entryId = menu.transaction.entryId
              setMenu(null)
              void onDeleteTransaction(entryId)
            }}
          >
            Delete
          </button>
        </div>
      )}
    </main>
  )
}
