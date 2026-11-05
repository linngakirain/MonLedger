'use client'

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type SubmitEvent,
} from 'react'
import { signOut as endSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type {
  AutofillResult,
  Category,
  CategoryRule,
  Transaction,
  Wallet,
} from '@monledger/shared/schema/index'
import { categoryForRemark } from '@monledger/shared/ledger/categoryRule'
import { kindForDirection } from '@monledger/shared/ledger/categories'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Select } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'
import { formatMoney, formatTime, transactionAmount } from '@/lib/format'
import { isMoneyAmount, sanitizeMoneyInput } from '@/lib/moneyInput'
import { ReceiptInputError, receiptToJpeg } from '@/lib/receiptInput'
import {
  DEFAULT_CURRENCY,
  isSupportedCurrency,
} from '@monledger/shared/ledger/currencies'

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

function categoriesForDirection(
  categories: Category[],
  direction: 'in' | 'out',
) {
  const kind = kindForDirection(direction)
  return categories.filter((item) => item.kind === kind)
}

export function Home() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [displayCurrency, setDisplayCurrency] = useState<string>(DEFAULT_CURRENCY)
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [rules, setRules] = useState<CategoryRule[]>([])
  const [ledger, setLedger] = useState<Transaction[]>([])
  const [walletId, setWalletId] = useState('')
  const [balanceOpen, setBalanceOpen] = useState(true)
  const [direction, setDirection] = useState<'in' | 'out'>('out')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [remark, setRemark] = useState('')
  const [ts, setTs] = useState('')
  const [formError, setFormError] = useState('')
  const [receiptPreview, setReceiptPreview] = useState<{
    image: string
    text: string
    configured: boolean
    amount: string | null
    direction: 'in' | 'out' | null
    category: string | null
    ts: string | null
    remark: string | null
    walletId: number | null
    message?: string
  } | null>(null)
  const [reading, setReading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingTransactionId, setEditingTransactionId] = useState<
    number | null
  >(null)
  const [listEditMode, setListEditMode] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{
    wallet?: boolean
    category?: boolean
    amount?: boolean
    ts?: boolean
  }>({})
  const receiptRef = useRef<HTMLInputElement>(null)
  const transactionFormRef = useRef<HTMLDivElement>(null)
  const [editMotionKey, setEditMotionKey] = useState(0)

  function invalidClass(flag?: boolean) {
    return flag ? 'border-destructive aria-invalid:border-destructive' : ''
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
    const nextCategories = (await categoryResponse.json()) as Category[]
    setCategories(nextCategories)
    setRules((await ruleResponse.json()) as CategoryRule[])
  }

  useEffect(() => {
    if (receiptPreview == null) {
      return
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setReceiptPreview(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [receiptPreview])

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
        const nextCurrency = isSupportedCurrency(body.displayCurrency)
          ? body.displayCurrency
          : DEFAULT_CURRENCY
        setUsername(body.username)
        setDisplayCurrency(nextCurrency)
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

  function beginEdit(transaction: Transaction) {
    const wallet = wallets.find(
      (item) => item.walletId === transaction.walletId,
    )
    if (wallet == null) {
      setFormError('That wallet is no longer available.')
      return
    }
    setFormError('')
    setFieldErrors({})
    setEditingId(transaction.entryId)
    setEditingTransactionId(transaction.transactionId)
    setWalletId(String(wallet.walletId))
    setDirection(transaction.debit > 0 ? 'in' : 'out')
    setAmount(Math.abs(transactionAmount(transaction)).toFixed(2))
    setCategory(transaction.category)
    setRemark(transaction.remark)
    setTs(toInputTime(transaction.ts))
    setEditMotionKey((key) => key + 1)
    requestAnimationFrame(() => {
      transactionFormRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      })
    })
  }

  function cancelEdit() {
    setEditingId(null)
    setEditingTransactionId(null)
    setWalletId('')
    setCategory('')
    setAmount('')
    setRemark('')
    setTs(nowLocal())
    setDirection('out')
    setFieldErrors({})
    setFormError('')
  }

  function finishListEditMode() {
    setListEditMode(false)
    cancelEdit()
  }

  async function onSubmitTransaction(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    const walletMissing = walletId === '' || Number.isNaN(Number(walletId))
    const wallet = wallets.find((item) => item.walletId === Number(walletId))
    const categoryMissing = category.trim().length < 1
    const amountInvalid = !isMoneyAmount(amount)
    const tsMissing = !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(ts)
    const nextErrors = {
      wallet: walletMissing || wallet == null,
      category: categoryMissing,
      amount: amountInvalid,
      ts: tsMissing,
    }
    setFieldErrors(nextErrors)
    if (
      nextErrors.wallet ||
      nextErrors.category ||
      nextErrors.amount ||
      nextErrors.ts
    ) {
      setFormError('Fill in all required fields (remark is optional).')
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
        setFormError('Check the amount, time, wallet, and category.')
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
      setWalletId('')
      setCategory('')
      setAmount('')
      setRemark('')
      setTs(nowLocal())
      setDirection('out')
      setFieldErrors({})
      setReceiptPreview(null)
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
    setReceiptPreview(null)
    setReading(true)
    try {
      let image: string
      try {
        image = await receiptToJpeg(file)
      } catch (error) {
        setFormError(
          error instanceof ReceiptInputError
            ? error.message
            : 'That file could not be prepared for scanning.',
        )
        return
      }
      if (image.length > 1_800_000) {
        setFormError('Use a smaller photo of the receipt.')
        return
      }
      const previewImage = `data:image/jpeg;base64,${image}`
      const response = await apiFetch('/transactions/autofill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          image,
          now: nowLocal(),
        }),
      })
      const body = (await response.json()) as AutofillResult
      if (!response.ok) {
        setFormError(body.message ?? 'That receipt could not be read.')
        return
      }
      setReceiptPreview({
        image: previewImage,
        text: body.text,
        configured: body.configured,
        amount: body.amount,
        direction: body.direction,
        category: body.category,
        ts: body.ts,
        remark: body.remark,
        walletId: body.walletId,
        message: body.message,
      })
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setReading(false)
    }
  }

  function confirmReceiptPreview() {
    if (receiptPreview == null) {
      return
    }
    if (
      !receiptPreview.configured ||
      receiptPreview.amount == null ||
      receiptPreview.direction == null ||
      receiptPreview.ts == null
    ) {
      return
    }
    setEditingId(null)
    setEditingTransactionId(null)
    setFieldErrors({})
    setAmount(receiptPreview.amount)
    setDirection(receiptPreview.direction)
    if (
      receiptPreview.category != null &&
      categoriesForDirection(categories, receiptPreview.direction).some(
        (item) => item.name === receiptPreview.category,
      )
    ) {
      setCategory(receiptPreview.category)
    } else {
      setCategory('')
    }
    setTs(receiptPreview.ts)
    setRemark(receiptPreview.remark ?? '')
    if (
      receiptPreview.walletId != null &&
      wallets.some((wallet) => wallet.walletId === receiptPreview.walletId)
    ) {
      setWalletId(String(receiptPreview.walletId))
    } else {
      setWalletId('')
    }
    setFormError('')
    setReceiptPreview(null)
  }

  async function onDeleteTransaction(entryId: number) {
    if (!window.confirm('Delete this transaction?')) {
      return
    }
    if (
      !window.confirm('This cannot be undone. Delete permanently?')
    ) {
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

      <div className="bg-card mx-auto w-full max-w-6xl flex-1">
        <div className="flex min-h-full flex-col lg:flex-row">
          <div
            aria-hidden={!balanceOpen}
            className={`overflow-hidden border-b transition-[max-width,opacity,transform] duration-300 ease-out lg:border-r lg:border-b-0 ${
              balanceOpen
                ? 'max-h-[80rem] max-w-full translate-x-0 opacity-100 lg:max-w-[18rem]'
                : 'pointer-events-none max-h-0 max-w-0 -translate-x-2 opacity-0 lg:max-h-none'
            }`}
          >
            <aside className="w-full px-5 py-6 lg:w-[18rem]">
              <div className="flex items-center justify-between gap-3">
                <p className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                  Balance
                </p>
                <button
                  type="button"
                  aria-expanded={true}
                  aria-label="Collapse balance column"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-medium"
                  onClick={() => setBalanceOpen(false)}
                >
                  ‹
                </button>
              </div>
              <p className="mt-1 text-3xl font-semibold tracking-tight break-all tabular-nums sm:break-normal">
                {balance == null
                  ? '—'
                  : `${formatMoney(balance)} ${displayCurrency}`}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                Default currency and wallets are managed in Settings.
              </p>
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

              <h1 className="mt-8 text-sm font-medium">Accounts</h1>
              <p className="text-muted-foreground mt-1 text-xs">
                Tap an account to open its details.
              </p>
              {wallets.length === 0 ? (
                <p className="text-muted-foreground mt-3 text-sm leading-6">
                  Add a wallet in Settings to start recording money.
                </p>
              ) : (
                <ul className="mt-3">
                  {wallets.map((wallet) => (
                    <li key={wallet.walletId} className="border-b">
                      <Link
                        href={`/wallets/${wallet.walletId}`}
                        className="hover:bg-muted/50 flex min-h-14 items-center justify-between gap-3 py-3"
                        tabIndex={balanceOpen ? undefined : -1}
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-medium underline-offset-4 hover:underline">
                            {wallet.name}
                          </span>
                          <span className="text-muted-foreground mt-1 block text-sm tabular-nums">
                            {formatMoney(wallet.balance)} {wallet.currency}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-muted-foreground shrink-0 text-base"
                        >
                          ›
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>

          <section className="min-w-0 flex-1 px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {balanceOpen ? null : (
              <button
                type="button"
                aria-expanded={false}
                aria-label="Expand balance column"
                className="bg-card mb-4 flex max-w-[12rem] flex-col items-start gap-1 border px-3 py-2 text-left shadow-sm transition-[opacity,transform] duration-300 ease-out"
                onClick={() => setBalanceOpen(true)}
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-sm font-medium">
                    ›
                  </span>
                  <span className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                    Balance
                  </span>
                </span>
                <span className="text-sm font-semibold break-all tabular-nums">
                  {balance == null
                    ? '—'
                    : `${formatMoney(balance)} ${displayCurrency}`}
                </span>
              </button>
            )}
            <h2 className="text-sm font-medium">Transactions</h2>
          {wallets.length === 0 ? (
            <p className="text-muted-foreground mt-4 text-sm">
              Add a wallet in Settings before recording transactions.
            </p>
          ) : null}
          {wallets.length === 0 ? null : (
            <div
              ref={transactionFormRef}
              key={editingId == null ? 'create' : `edit-${editMotionKey}`}
              className={
                editingId == null ? 'mt-4' : 'animate-edit-nudge mt-4'
              }
            >
            <form
              className="grid items-start gap-x-4 gap-y-3 sm:grid-cols-2 [&>*]:min-w-0"
              onSubmit={onSubmitTransaction}
            >
              <Field label="Wallet" htmlFor="wallet">
                <Select
                  id="wallet"
                  value={walletId}
                  aria-invalid={fieldErrors.wallet === true}
                  className={invalidClass(fieldErrors.wallet)}
                  onChange={(event) => {
                    setWalletId(event.target.value)
                    setFieldErrors((current) => ({
                      ...current,
                      wallet: false,
                    }))
                  }}
                >
                  <option value="">Select a wallet</option>
                  {wallets.map((wallet) => (
                    <option key={wallet.walletId} value={wallet.walletId}>
                      {wallet.name} · {wallet.currency}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Income / Expense" htmlFor="direction-out">
                <SegmentedControl
                  value={direction}
                  aria-label="Income or expense"
                  options={[
                    { value: 'out', label: 'Expense', id: 'direction-out' },
                    { value: 'in', label: 'Income' },
                  ]}
                  onChange={(next) => {
                    setDirection(next)
                    const options = categoriesForDirection(categories, next)
                    if (!options.some((item) => item.name === category)) {
                      setCategory('')
                    }
                  }}
                />
              </Field>
              <Field label="Category" htmlFor="category">
                <Select
                  id="category"
                  value={category}
                  aria-invalid={fieldErrors.category === true}
                  className={invalidClass(fieldErrors.category)}
                  disabled={
                    categoriesForDirection(categories, direction).length ===
                      0 && category.length === 0
                  }
                  onChange={(event) => {
                    setCategory(event.target.value)
                    setFieldErrors((current) => ({
                      ...current,
                      category: false,
                    }))
                  }}
                >
                  <option value="">
                    {categoriesForDirection(categories, direction).length === 0
                      ? 'Add categories in Settings'
                      : 'Select a category'}
                  </option>
                  {category.length > 0 &&
                  !categoriesForDirection(categories, direction).some(
                    (item) => item.name === category,
                  ) ? (
                    <option value={category}>{category}</option>
                  ) : null}
                  {categoriesForDirection(categories, direction).map(
                    (item) => (
                      <option key={item.name} value={item.name}>
                        {item.name}
                      </option>
                    ),
                  )}
                </Select>
              </Field>
              <Field label="Amount" htmlFor="amount">
                <Input
                  id="amount"
                  inputMode="decimal"
                  value={amount}
                  aria-invalid={fieldErrors.amount === true}
                  className={invalidClass(fieldErrors.amount)}
                  onChange={(event) => {
                    setAmount(sanitizeMoneyInput(event.target.value))
                    setFieldErrors((current) => ({
                      ...current,
                      amount: false,
                    }))
                  }}
                />
              </Field>
              <Field label="Time" htmlFor="ts">
                <Input
                  id="ts"
                  type="datetime-local"
                  value={ts}
                  aria-invalid={fieldErrors.ts === true}
                  className={`appearance-none ${invalidClass(fieldErrors.ts)}`}
                  onChange={(event) => {
                    setTs(event.target.value)
                    setFieldErrors((current) => ({ ...current, ts: false }))
                  }}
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
                    if (
                      matched != null &&
                      categoriesForDirection(categories, direction).some(
                        (item) => item.name === matched,
                      )
                    ) {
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
                  {editingId == null
                    ? 'Add transaction'
                    : 'Update transaction'}
                </Button>
                <input
                  ref={receiptRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf,.pdf"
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
            </div>
          )}

          <FormError message={formError} className="mt-4" />

          <div className="mt-8 flex items-center justify-between gap-3">
            <h3 className="text-sm font-medium">Transaction record</h3>
            {transactions.length === 0 ? null : (
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
                disabled={submitting}
                onClick={() => {
                  if (listEditMode) {
                    finishListEditMode()
                    return
                  }
                  setListEditMode(true)
                }}
              >
                {listEditMode ? 'Done' : 'Edit'}
              </button>
            )}
          </div>

          {transactions.length === 0 ? (
            <p className="text-muted-foreground mt-3 text-sm">
              No transactions yet.
            </p>
          ) : (
            <>
              <ul className="mt-3 lg:hidden">
                {transactions.map((transaction) => {
                  const amount = transactionAmount(transaction)
                  const selected =
                    listEditMode &&
                    editingTransactionId === transaction.transactionId
                  return (
                    <li
                      key={transaction.transactionId}
                      className={`min-w-0 border-b py-3 ${
                        selected ? 'bg-muted' : ''
                      } ${listEditMode ? 'cursor-pointer' : ''}`}
                      onClick={() => {
                        if (listEditMode) {
                          beginEdit(transaction)
                        }
                      }}
                    >
                      <div className="flex gap-3">
                        {listEditMode ? (
                          <button
                            type="button"
                            aria-label="Delete transaction"
                            className="text-destructive inline-flex size-11 shrink-0 items-center justify-center text-lg leading-none"
                            disabled={submitting}
                            onClick={(event) => {
                              event.stopPropagation()
                              void onDeleteTransaction(transaction.entryId)
                            }}
                          >
                            ×
                          </button>
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <p className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate tabular-nums">
                              {formatTime(transaction.ts)}
                            </span>
                            <span
                              className={`shrink-0 text-right tabular-nums ${
                                amount < 0 ? 'text-destructive' : 'text-income'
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
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 hidden min-w-0 overflow-x-auto lg:block">
                <table className="w-full table-fixed border-collapse text-left text-sm">
                  <thead className="text-muted-foreground border-b text-xs uppercase">
                    <tr>
                      {listEditMode ? (
                        <th className="w-12 py-2 pr-2 text-left font-medium">
                          <span className="sr-only">Delete</span>
                        </th>
                      ) : null}
                      <th className="w-[22%] py-2 pr-4 text-left font-medium">
                        Time
                      </th>
                      <th className="w-[20%] py-2 pr-4 text-left font-medium">
                        Wallet
                      </th>
                      <th className="w-36 py-2 pr-2 text-left font-medium">
                        Category
                      </th>
                      <th className="w-44 py-2 pr-8 text-right font-medium">
                        Amount
                      </th>
                      <th className="py-2 pl-4 text-left font-medium">
                        Remark
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((transaction) => {
                      const amount = transactionAmount(transaction)
                      const selected =
                        listEditMode &&
                        editingTransactionId === transaction.transactionId
                      return (
                        <tr
                          key={transaction.transactionId}
                          className={`border-b ${
                            listEditMode ? 'cursor-pointer' : ''
                          }`}
                          onClick={() => {
                            if (listEditMode) {
                              beginEdit(transaction)
                            }
                          }}
                        >
                          {listEditMode ? (
                            <td
                              className={`py-3 pr-2 text-left ${selected ? 'bg-muted' : ''}`}
                            >
                              <button
                                type="button"
                                aria-label="Delete transaction"
                                className="text-destructive inline-flex size-9 items-center justify-center text-lg leading-none"
                                disabled={submitting}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void onDeleteTransaction(transaction.entryId)
                                }}
                              >
                                ×
                              </button>
                            </td>
                          ) : null}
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
                            className={`w-44 py-3 pr-8 text-right tabular-nums ${
                              selected ? 'bg-muted' : ''
                            } ${amount < 0 ? 'text-destructive' : 'text-income'}`}
                          >
                            {formatMoney(amount)}{' '}
                            {transactionCurrency(transaction)}
                          </td>
                          <td
                            className={`truncate py-3 pl-4 text-left ${selected ? 'bg-muted' : ''}`}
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
      </div>

      {receiptPreview != null ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
          role="presentation"
          onClick={() => setReceiptPreview(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-scan-title"
            className="bg-card flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-xl border shadow-lg sm:rounded-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
              <div>
                <h2
                  id="receipt-scan-title"
                  className="text-base font-semibold tracking-tight"
                >
                  Receipt scan
                </h2>
                <p className="text-muted-foreground mt-0.5 text-sm">
                  Fact-check the scan, then confirm to fill the transaction
                  form.
                </p>
              </div>
              <button
                type="button"
                className="text-muted-foreground hover:bg-muted inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm"
                aria-label="Close"
                onClick={() => setReceiptPreview(null)}
              >
                ✕
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="bg-muted/40 overflow-hidden rounded-lg border">
                  <p className="text-muted-foreground border-b px-3 py-2 text-xs font-medium tracking-wide uppercase">
                    Uploaded image
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receiptPreview.image}
                    alt="Uploaded receipt"
                    className="max-h-64 w-full object-contain bg-black/5 p-2"
                  />
                </div>
                <div className="bg-muted/40 flex min-h-0 flex-col overflow-hidden rounded-lg border">
                  <p className="text-muted-foreground border-b px-3 py-2 text-xs font-medium tracking-wide uppercase">
                    Scanned text
                  </p>
                  <pre className="max-h-64 flex-1 overflow-auto px-3 py-2 text-xs leading-5 whitespace-pre-wrap">
                    {receiptPreview.text}
                  </pre>
                </div>
              </div>

              <div className="rounded-lg border px-3 py-3">
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Autofill from assistant
                </p>
                {receiptPreview.configured ? (
                  <>
                    <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-muted-foreground">Amount</dt>
                        <dd className="font-medium">
                          {receiptPreview.amount ?? 'N/A'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          Income / Expense
                        </dt>
                        <dd className="font-medium">
                          {receiptPreview.direction === 'in'
                            ? 'Income'
                            : receiptPreview.direction === 'out'
                              ? 'Expense'
                              : 'N/A'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Category</dt>
                        <dd className="font-medium">
                          {receiptPreview.category ?? 'N/A'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Wallet</dt>
                        <dd className="font-medium">
                          {receiptPreview.walletId != null
                            ? (wallets.find(
                                (wallet) =>
                                  wallet.walletId === receiptPreview.walletId,
                              )?.name ?? String(receiptPreview.walletId))
                            : 'N/A'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Time</dt>
                        <dd className="font-medium">
                          {receiptPreview.ts ?? 'N/A'}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-muted-foreground">Remark</dt>
                        <dd className="font-medium">
                          {receiptPreview.remark != null &&
                          receiptPreview.remark.length > 0
                            ? receiptPreview.remark
                            : 'N/A'}
                        </dd>
                      </div>
                    </dl>
                    {receiptPreview.amount != null ? (
                      <p className="text-muted-foreground mt-3 text-sm">
                        Check these figures before confirming. You are
                        responsible for their accuracy.
                      </p>
                    ) : (
                      <p className="text-muted-foreground mt-3 text-sm">
                        {receiptPreview.message ??
                          'The assistant could not fill the form from this receipt.'}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-muted-foreground">Amount</dt>
                        <dd className="font-medium">N/A</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          Income / Expense
                        </dt>
                        <dd className="font-medium">N/A</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Category</dt>
                        <dd className="font-medium">N/A</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Wallet</dt>
                        <dd className="font-medium">N/A</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Time</dt>
                        <dd className="font-medium">N/A</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-muted-foreground">Remark</dt>
                        <dd className="font-medium">N/A</dd>
                      </div>
                    </dl>
                    <p className="text-muted-foreground mt-3 text-sm">
                      Click your username (top right) to open user account
                      settings and add an HKU API key for receipt autofill.
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t px-4 py-3 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-12 text-base sm:h-9 sm:text-sm"
                onClick={() => setReceiptPreview(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="h-12 text-base sm:h-9 sm:text-sm"
                disabled={
                  !receiptPreview.configured ||
                  receiptPreview.amount == null ||
                  receiptPreview.direction == null ||
                  receiptPreview.ts == null
                }
                onClick={confirmReceiptPreview}
              >
                Confirm & fill form
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  )
}
