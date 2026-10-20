'use client'

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent,
  type MouseEvent,
  type SubmitEvent,
} from 'react'
import { signOut as endSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type {
  AutofillResult,
  CategoryRule,
  Transaction,
  Wallet,
} from '@monledger/shared/schema/index'
import { categoryForRemark } from '@monledger/shared/ledger/categoryRule'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { CategoryInput } from '@/components/ui/category-input'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'
import { formatMoney, formatTime, transactionAmount } from '@/lib/format'

function receiptImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      URL.revokeObjectURL(url)
      if (context == null) {
        reject(new Error('image'))
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', 0.7)
      resolve(data.slice(data.indexOf(',') + 1))
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image'))
    }
    image.src = url
  })
}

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
  const [displayCurrency, setDisplayCurrency] = useState('HKD')
  const [draftCurrency, setDraftCurrency] = useState('HKD')
  const [editingCurrency, setEditingCurrency] = useState(false)
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [rules, setRules] = useState<CategoryRule[]>([])
  const [ledger, setLedger] = useState<Transaction[]>([])
  const [walletName, setWalletName] = useState('')
  const [walletCurrency, setWalletCurrency] = useState('HKD')
  const [addingWallet, setAddingWallet] = useState(false)
  const [walletId, setWalletId] = useState('')
  const [direction, setDirection] = useState<'in' | 'out'>('out')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [remark, setRemark] = useState('')
  const [ts, setTs] = useState('')
  const [formError, setFormError] = useState('')
  const [receiptNote, setReceiptNote] = useState(false)
  const [reading, setReading] = useState(false)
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
  const receiptRef = useRef<HTMLInputElement>(null)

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
    const [
      walletResponse,
      transactionResponse,
      categoryResponse,
      ruleResponse,
    ] = await Promise.all([
      apiFetch('/wallets', { credentials: 'include' }),
      apiFetch('/transactions?all=1', { credentials: 'include' }),
      apiFetch('/categories', { credentials: 'include' }),
      apiFetch('/rules', { credentials: 'include' }),
    ])
    if (
      walletResponse.status === 403 ||
      transactionResponse.status === 403 ||
      categoryResponse.status === 403 ||
      ruleResponse.status === 403
    ) {
      router.replace('/')
      return
    }
    if (
      !walletResponse.ok ||
      !transactionResponse.ok ||
      !categoryResponse.ok ||
      !ruleResponse.ok
    ) {
      setFormError('Something went wrong. Try again.')
      return
    }
    const nextWallets = (await walletResponse.json()) as Wallet[]
    setWallets(nextWallets)
    setLedger((await transactionResponse.json()) as Transaction[])
    setCategories((await categoryResponse.json()) as string[])
    setRules((await ruleResponse.json()) as CategoryRule[])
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
    setTs((current) => current || nowLocal())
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
        const nextCurrency = body.displayCurrency || 'HKD'
        setUsername(body.username)
        setDisplayCurrency(nextCurrency)
        setDraftCurrency(nextCurrency)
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
      await endSession({ redirect: false })
      router.replace('/')
    } catch {
      setFormError('Could not sign out.')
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
    if (!/^[A-Za-z]{3}$/.test(walletCurrency)) {
      setFormError('Enter a 3-letter currency.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name,
          currency: walletCurrency.trim().toUpperCase(),
        }),
      })
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setWalletName('')
      setWalletCurrency('HKD')
      setAddingWallet(false)
      await loadLedger()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  function beginEdit(transaction: Transaction) {
    const wallet = wallets.find(
      (item) => item.walletId === transaction.walletId,
    )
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
    const wallet = wallets.find((item) => item.walletId === Number(walletId))
    if (wallet == null) {
      setFormError('Choose a wallet.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch(
        editingId == null ? '/transactions' : `/transactions/${editingId}`,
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
      setReceiptNote(false)
      await loadLedger()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onReceipt(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file == null) {
      return
    }
    setFormError('')
    setReceiptNote(false)
    setReading(true)
    try {
      const image = await receiptImage(file)
      if (image.length > 1_800_000) {
        setFormError('Use a smaller photo of the receipt.')
        return
      }
      const response = await apiFetch('/transactions/autofill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          image,
          now: nowLocal(),
        }),
      })
      const body = (await response.json()) as AutofillResult & {
        message?: string
      }
      if (!response.ok) {
        setFormError(body.message ?? 'That receipt could not be read.')
        return
      }
      setEditingId(null)
      setEditingTransactionId(null)
      setAmount(body.amount)
      setDirection(body.direction)
      setCategory(body.category)
      setTs(body.ts)
      setRemark(body.remark)
      if (
        body.walletId != null &&
        wallets.some((wallet) => wallet.walletId === body.walletId)
      ) {
        setWalletId(String(body.walletId))
      }
      setReceiptNote(true)
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setReading(false)
    }
  }

  async function onDeleteTransaction(entryId: number) {
    if (!window.confirm('Delete this transaction?')) {
      return
    }
    setFormError('')
    setSubmitting(true)
    try {
      const response = await apiFetch(`/transactions/${entryId}`, {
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

  const transactions = ledger.slice(0, 50)
  let balance: number | null = 0
  const byCurrency = new Map<string, number>()
  for (const wallet of wallets) {
    const currency = wallet.currency || 'HKD'
    byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + wallet.balance)
    if (balance != null) {
      if (wallet.displayBalance == null) {
        balance = null
      } else {
        balance += wallet.displayBalance
      }
    }
  }
  const currencyLines = [...byCurrency.entries()].sort((a, b) => {
    if (a[0] === displayCurrency) {
      return -1
    }
    if (b[0] === displayCurrency) {
      return 1
    }
    return a[0].localeCompare(b[0])
  })
  const rateError = balance == null ? 'Exchange rates are unavailable.' : ''

  function transactionCurrency(transaction: Transaction) {
    return (
      wallets.find((item) => item.walletId === transaction.walletId)
        ?.currency || ''
    )
  }

  function walletLabel(transaction: Transaction) {
    const wallet = wallets.find(
      (item) => item.walletId === transaction.walletId,
    )
    if (wallet == null) {
      return transaction.account
    }
    const shared = wallets.some(
      (item) => item.walletId !== wallet.walletId && item.name === wallet.name,
    )
    return shared ? `${wallet.name} · ${wallet.currency}` : wallet.name
  }

  async function onDisplayCurrency(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (!/^[A-Za-z]{3}$/.test(draftCurrency)) {
      setFormError('Enter a 3-letter currency.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/auth/currency', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          currency: draftCurrency.trim().toUpperCase(),
        }),
      })
      if (!response.ok) {
        setFormError('Enter a 3-letter currency.')
        return
      }
      const next = draftCurrency.trim().toUpperCase()
      setDisplayCurrency(next)
      setDraftCurrency(next)
      setEditingCurrency(false)
      await loadLedger()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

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

      <div className="bg-card mx-auto grid w-full max-w-6xl flex-1 lg:grid-cols-[18rem_1fr]">
        <aside className="border-b px-5 py-6 lg:border-r lg:border-b-0">
          <p className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
            Balance
          </p>
          {editingCurrency ? (
            <form
              className="mt-1 flex flex-wrap items-center gap-3"
              onSubmit={onDisplayCurrency}
            >
              <p className="text-3xl font-semibold tracking-tight break-all tabular-nums sm:break-normal">
                {balance == null ? '—' : formatMoney(balance)}
              </p>
              <Input
                id="display-currency"
                aria-label="Display currency"
                value={draftCurrency}
                maxLength={3}
                autoCapitalize="characters"
                autoFocus
                className="h-11 w-24 lg:h-9"
                onChange={(event) => setDraftCurrency(event.target.value)}
              />
              <Button
                type="submit"
                className="h-11 text-base lg:h-9 lg:text-sm"
                disabled={submitting}
              >
                Save
              </Button>
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                disabled={submitting}
                onClick={() => {
                  setDraftCurrency(displayCurrency)
                  setFormError('')
                  setEditingCurrency(false)
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <p className="text-3xl font-semibold tracking-tight break-all tabular-nums sm:break-normal">
                {balance == null
                  ? '—'
                  : `${formatMoney(balance)} ${displayCurrency}`}
              </p>
              <button
                type="button"
                aria-label="Edit display currency"
                className="inline-flex size-11 cursor-pointer items-center justify-center"
                onClick={() => {
                  setFormError('')
                  setDraftCurrency(displayCurrency)
                  setEditingCurrency(true)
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
            </div>
          )}
          {currencyLines.length === 0 ? null : (
            <ul className="mt-2">
              {currencyLines.map(([currency, total]) => (
                <li
                  key={currency}
                  className="text-muted-foreground text-sm tabular-nums"
                >
                  {formatMoney(total)} {currency}
                </li>
              ))}
            </ul>
          )}
          {rateError === '' ? null : (
            <p className="text-muted-foreground mt-2 text-sm">{rateError}</p>
          )}

          <div className="mt-8 flex items-center justify-between gap-3">
            <h1 className="text-sm font-medium">Wallets</h1>
            {addingWallet ? (
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline lg:hidden"
                onClick={() => {
                  setAddingWallet(false)
                  setFormError('')
                }}
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline lg:hidden"
                onClick={() => setAddingWallet(true)}
              >
                Add
              </button>
            )}
          </div>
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
                      {formatMoney(wallet.balance)} {wallet.currency}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <form
            className={`mt-6 space-y-3 ${addingWallet ? '' : 'hidden lg:block'}`}
            onSubmit={onCreateWallet}
          >
            <Field label="Wallet name" htmlFor="wallet-name">
              <Input
                id="wallet-name"
                value={walletName}
                maxLength={40}
                onChange={(event) => setWalletName(event.target.value)}
              />
            </Field>
            <Field label="Currency" htmlFor="wallet-currency">
              <Input
                id="wallet-currency"
                value={walletCurrency}
                maxLength={3}
                autoCapitalize="characters"
                onChange={(event) => setWalletCurrency(event.target.value)}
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
          <h2 className="text-sm font-medium">Transactions</h2>
          {wallets.length === 0 ? null : (
            <form
              className="mt-4 grid items-start gap-x-4 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0"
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
                      {wallet.name} · {wallet.currency}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Direction" htmlFor="direction-out">
                <div
                  role="group"
                  className="border-input grid h-12 grid-cols-2 border lg:h-10"
                >
                  <button
                    id="direction-out"
                    type="button"
                    aria-pressed={direction === 'out'}
                    className={`h-full text-base lg:text-sm ${
                      direction === 'out'
                        ? 'bg-destructive/10 font-medium text-destructive'
                        : 'bg-card'
                    }`}
                    onClick={() => setDirection('out')}
                  >
                    Money out
                  </button>
                  <button
                    type="button"
                    aria-pressed={direction === 'in'}
                    className={`border-input h-full border-l text-base lg:text-sm ${
                      direction === 'in'
                        ? 'bg-foreground font-medium text-background'
                        : 'bg-card'
                    }`}
                    onClick={() => setDirection('in')}
                  >
                    Money in
                  </button>
                </div>
              </Field>
              <Field label="Category" htmlFor="category">
                <CategoryInput
                  id="category"
                  value={category}
                  categories={categories}
                  onChange={setCategory}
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
                  className="appearance-none"
                  onChange={(event) => setTs(event.target.value)}
                />
              </Field>
              <Field label="Remark" htmlFor="remark">
                <Input
                  id="remark"
                  value={remark}
                  maxLength={80}
                  onChange={(event) => {
                    const next = event.target.value
                    setRemark(next)
                    const matched = categoryForRemark(next, rules)
                    if (matched != null) {
                      setCategory(matched)
                    }
                  }}
                />
              </Field>
              <div className="flex items-center gap-4 sm:col-span-2">
                <Button
                  type="submit"
                  className="h-12 text-base lg:h-9 lg:text-sm"
                  disabled={submitting || reading}
                >
                  {editingId == null ? 'Add transaction' : 'Save transaction'}
                </Button>
                <input
                  ref={receiptRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={onReceipt}
                />
                <Button
                  type="button"
                  variant="outline"
                  aria-label={reading ? 'Reading receipt' : 'Upload receipt'}
                  className="h-12 w-12 p-0 lg:h-9 lg:w-9"
                  disabled={reading || submitting}
                  onClick={() => receiptRef.current?.click()}
                >
                  <svg
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                    className="size-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <path d="M4 2.5h6l2 2V13.5H4V2.5z" />
                    <path d="M10 2.5V4.5h2M6 7.5h4M6 10h4" />
                  </svg>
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
          {receiptNote ? (
            <p className="text-muted-foreground mt-4 text-sm">
              These figures were read from the receipt. Check them before
              saving. You are responsible for their accuracy.
            </p>
          ) : null}

          {transactions.length === 0 ? (
            <p className="text-muted-foreground mt-6 text-sm">
              No transactions yet.
            </p>
          ) : (
            <>
              <ul className="mt-6 lg:hidden">
                {transactions.map((transaction) => {
                  const amount = transactionAmount(transaction)
                  return (
                    <li
                      key={transaction.transactionId}
                      className={`min-w-0 border-b py-3 ${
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
                      <p className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate tabular-nums">
                          {formatTime(transaction.ts)}
                        </span>
                        <span
                          className={`shrink-0 text-right tabular-nums ${
                            amount < 0 ? 'text-destructive' : ''
                          }`}
                        >
                          {formatMoney(amount)}{' '}
                          {transactionCurrency(transaction)}
                        </span>
                      </p>
                      <p className="mt-1 truncate text-sm">
                        {walletLabel(transaction)}
                      </p>
                      <p className="mt-1 text-sm break-words">
                        {transaction.category}
                      </p>
                      {transaction.remark ? (
                        <p className="text-muted-foreground mt-1 text-sm break-words">
                          {transaction.remark}
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              <div className="mt-6 hidden min-w-0 overflow-x-auto lg:block">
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
                            {walletLabel(transaction)}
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
                            {formatMoney(amount)}{' '}
                            {transactionCurrency(transaction)}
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
          className="bg-card fixed z-50 min-w-40 border py-1 shadow-md"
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
