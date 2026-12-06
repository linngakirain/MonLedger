'use client'

import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import type {
  Category,
  Goal,
  Transaction,
  Wallet,
} from '@monledger/shared/schema/index'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { HoverNote } from '@/components/ui/hover-note'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'
import { formatMoney, transactionAmount } from '@/lib/format'
import { isMoneyAmount, sanitizeMoneyInput } from '@/lib/moneyInput'
import { goalProgress } from '@monledger/shared/ledger/goalProgress'
import { savingScenario } from '@monledger/shared/ledger/whatIf'
import {
  DEFAULT_CURRENCY,
  currencySelectOptions,
  isSupportedCurrency,
} from '@monledger/shared/ledger/currencies'

function money(amount: number, currency: string) {
  return `${formatMoney(amount)} ${currency}`
}

function percent(rate: number) {
  return `${Math.round(rate * 100)}%`
}

function GoalStat({
  label,
  hint,
  valueClassName,
  wide,
  children,
}: {
  label: string
  hint: string
  valueClassName?: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={`min-w-0 border-b py-3 ${wide ? 'sm:col-span-2 lg:col-span-2' : ''}`}
    >
      <dt className="group relative inline-block max-w-full">
        <span className="text-muted-foreground cursor-help text-left text-xs tracking-[0.14em] uppercase underline-offset-4 group-hover:underline">
          {label}
        </span>
        <HoverNote className="top-full left-0">{hint}</HoverNote>
      </dt>
      <dd
        className={`mt-1 text-sm break-all tabular-nums sm:break-normal ${valueClassName ?? ''}`}
      >
        {children}
      </dd>
    </div>
  )
}

type Progress = ReturnType<typeof goalProgress>

type AdjustableLine = {
  key: string
  category: string
  direction: 'in' | 'out'
  amount: string
  ceiling: number
}

function amountOf(value: string) {
  return /^\d{1,8}(\.\d{1,2})?$/.test(value) ? Number(value) : 0
}

function sliderStep(max: number) {
  if (max >= 100_000) {
    return 100
  }
  if (max >= 1_000) {
    return 10
  }
  if (max >= 50) {
    return 1
  }
  return 0.01
}

function sliderMax(startingAmount: number) {
  return Math.ceil(Math.max(startingAmount * 2, 1_000))
}

function sumKey(direction: 'in' | 'out', category: string) {
  return `${direction}\0${category}`
}

/** One monthly slider per catalog category, plus any transaction name missing from the catalog. */
function categoryAdjustments(
  categories: Category[],
  lines: { category: string; direction: 'in' | 'out'; amount: number }[],
  elapsedMonths: number,
): AdjustableLine[] {
  const months = Math.max(elapsedMonths, 1)
  const sums = new Map<string, number>()
  for (const line of lines) {
    const key = sumKey(line.direction, line.category)
    sums.set(key, (sums.get(key) ?? 0) + line.amount)
  }
  const used = new Set<string>()
  const rows: AdjustableLine[] = []
  for (const category of categories) {
    const direction = category.kind === 'income' ? 'in' : 'out'
    const key = sumKey(direction, category.name)
    used.add(key)
    const amount = Math.round(((sums.get(key) ?? 0) / months) * 100) / 100
    rows.push({
      key: `cat-${direction}-${category.name}`,
      category: category.name,
      direction,
      amount: amount.toFixed(2),
      ceiling: sliderMax(amount),
    })
  }
  for (const [key, raw] of sums) {
    if (used.has(key)) {
      continue
    }
    const split = key.indexOf('\0')
    const direction = key.slice(0, split) as 'in' | 'out'
    const category = key.slice(split + 1)
    const amount = Math.round((raw / months) * 100) / 100
    rows.push({
      key: `extra-${direction}-${category}`,
      category,
      direction,
      amount: amount.toFixed(2),
      ceiling: sliderMax(amount),
    })
  }
  return rows
}

function AmountSlider({
  id,
  category,
  value,
  max,
  tone,
  onAmount,
}: {
  id: string
  category: string
  value: string
  max: number
  tone?: 'in' | 'out'
  onAmount: (value: string) => void
}) {
  const parsed = /^\d{1,8}(\.\d{1,2})?$/.test(value) ? Number(value) : 0
  const ceiling = Math.max(1, Math.min(max, 99_999_999))
  const position = Math.min(ceiling, Math.max(0, parsed))
  const toneClass = tone === 'out' ? 'text-destructive' : ''
  return (
    <div className="min-w-0">
      <div
        className={`border-input grid h-10 min-w-0 grid-cols-[minmax(0,1fr)_6.5rem] items-center border lg:grid-cols-10 ${toneClass}`}
      >
        <span className="min-w-0 truncate px-3 text-sm lg:col-span-6">
          {category}
        </span>
        <input
          id={id}
          inputMode="decimal"
          aria-label={category === '' ? 'Amount' : `${category} amount`}
          value={value}
          className="border-input box-border h-10 w-full min-w-0 border-l bg-transparent px-2 text-right text-sm tabular-nums outline-none lg:col-span-4"
          onChange={(event) => onAmount(sanitizeMoneyInput(event.target.value))}
        />
      </div>
      <input
        type="range"
        aria-label={category === '' ? 'Amount' : `${category} amount`}
        min={0}
        max={ceiling}
        step={sliderStep(ceiling)}
        value={position}
        className={`mt-2 h-8 w-full min-w-0 cursor-pointer ${tone === 'out' ? 'accent-destructive' : 'accent-foreground'}`}
        onChange={(event) => onAmount(Number(event.target.value).toFixed(2))}
      />
    </div>
  )
}

export function Goals() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [goals, setGoals] = useState<Goal[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [today, setToday] = useState('')
  const [figureSet, setFigureSet] = useState<{
    goals: Goal[]
    transactions: Transaction[]
    wallets: Wallet[]
    today: string
    figures: Record<number, Progress | 'unavailable'>
    lines: Record<number, Transaction[]>
  } | null>(null)
  const [trialGoalId, setTrialGoalId] = useState<number | null>(null)
  const [adjustments, setAdjustments] = useState<AdjustableLine[]>([])
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY)
  const [completion, setCompletion] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftTarget, setDraftTarget] = useState('')
  const [draftCurrency, setDraftCurrency] = useState('')
  const [draftCompletion, setDraftCompletion] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function loadGoals() {
    const [goalResponse, transactionResponse, walletResponse, categoryResponse] =
      await Promise.all([
        apiFetch('/goals/records', { credentials: 'include' }),
        apiFetch('/transactions?all=1', { credentials: 'include' }),
        apiFetch('/wallets', { credentials: 'include' }),
        apiFetch('/categories', { credentials: 'include' }),
      ])
    if (
      goalResponse.status === 403 ||
      transactionResponse.status === 403 ||
      walletResponse.status === 403 ||
      categoryResponse.status === 403
    ) {
      router.replace('/')
      return
    }
    if (
      !goalResponse.ok ||
      !transactionResponse.ok ||
      !walletResponse.ok ||
      !categoryResponse.ok
    ) {
      setFormError('Something went wrong. Try again.')
      return
    }
    setGoals((await goalResponse.json()) as Goal[])
    setTransactions((await transactionResponse.json()) as Transaction[])
    setWallets((await walletResponse.json()) as Wallet[])
    setCategories((await categoryResponse.json()) as Category[])
  }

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
        const now = new Date()
        const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
        setToday(local.toISOString().slice(0, 10))
        setUsername(body.username)
        setCurrency(
          isSupportedCurrency(body.displayCurrency)
            ? body.displayCurrency
            : DEFAULT_CURRENCY,
        )
        await loadGoals()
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

  useEffect(() => {
    if (today === '') {
      return
    }
    let cancelled = false
    async function convertGoals() {
      try {
        const next: Record<number, Progress | 'unavailable'> = {}
        const lineSets: Record<number, Transaction[]> = {}
        const prepared = new Map<number, Transaction[]>()
        const pending: { goalId: number; index: number }[] = []
        const items: { amount: number; from: string; to: string }[] = []

        for (const goal of goals) {
          if (goal.currency === '' || goal.completion === '') {
            continue
          }
          const rows: Transaction[] = []
          let needsRate = false
          for (const transaction of transactions) {
            const from =
              wallets.find((item) => item.walletId === transaction.walletId)
                ?.currency || 'HKD'
            if (from === goal.currency) {
              rows.push(transaction)
            } else {
              needsRate = true
              pending.push({ goalId: goal.goalId, index: rows.length })
              items.push({
                amount: transactionAmount(transaction),
                from,
                to: goal.currency,
              })
              rows.push(transaction)
            }
          }
          prepared.set(goal.goalId, rows)
          if (!needsRate) {
            lineSets[goal.goalId] = rows
            next[goal.goalId] = goalProgress(goal, rows, today)
          }
        }

        if (items.length > 0) {
          let amounts: (number | null)[] = []
          let failed = false
          for (let start = 0; start < items.length; start += 5000) {
            const response = await apiFetch('/rates', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ items: items.slice(start, start + 5000) }),
            })
            if (!response.ok) {
              failed = true
              break
            }
            const body = (await response.json()) as {
              amounts: (number | null)[]
            }
            amounts = amounts.concat(body.amounts)
          }

          const converted = new Map<number, Transaction[]>()
          for (const [goalId, rows] of prepared) {
            converted.set(
              goalId,
              rows.map((row) => ({ ...row })),
            )
          }
          const blocked = new Set<number>()
          if (!failed) {
            pending.forEach((job, index) => {
              const amount = amounts[index]
              const rows = converted.get(job.goalId)
              if (rows == null || amount == null) {
                blocked.add(job.goalId)
                return
              }
              rows[job.index] = {
                ...rows[job.index],
                debit: amount > 0 ? amount : 0,
                credit: amount < 0 ? -amount : 0,
              }
            })
          }

          for (const goal of goals) {
            if (next[goal.goalId] != null) {
              continue
            }
            if (failed || blocked.has(goal.goalId)) {
              next[goal.goalId] = 'unavailable'
              continue
            }
            const rows = converted.get(goal.goalId)
            if (rows != null) {
              lineSets[goal.goalId] = rows
              next[goal.goalId] = goalProgress(goal, rows, today)
            }
          }
        }

        if (!cancelled) {
          setFigureSet({
            goals,
            transactions,
            wallets,
            today,
            figures: next,
            lines: lineSets,
          })
        }
      } catch {
        if (cancelled) {
          return
        }
        const next: Record<number, Progress | 'unavailable'> = {}
        const lineSets: Record<number, Transaction[]> = {}
        for (const goal of goals) {
          if (goal.currency === '' || goal.completion === '') {
            continue
          }
          const foreign = transactions.some((transaction) => {
            const from =
              wallets.find((item) => item.walletId === transaction.walletId)
                ?.currency || 'HKD'
            return from !== goal.currency
          })
          if (foreign) {
            next[goal.goalId] = 'unavailable'
          } else {
            lineSets[goal.goalId] = transactions
            next[goal.goalId] = goalProgress(goal, transactions, today)
          }
        }
        setFigureSet({
          goals,
          transactions,
          wallets,
          today,
          figures: next,
          lines: lineSets,
        })
      }
    }
    void convertGoals()
    return () => {
      cancelled = true
    }
  }, [goals, transactions, wallets, today])

  function validTarget(value: string) {
    return isMoneyAmount(value)
  }

  function validCurrency(value: string) {
    return (
      isSupportedCurrency(value) ||
      /^[A-Z]{3}$/.test(value.trim().toUpperCase())
    )
  }

  function validDate(value: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value)
  }

  function closeTrial() {
    setTrialGoalId(null)
    setAdjustments([])
  }

  function openTrial(goal: Goal) {
    setFormError('')
    if (trialGoalId === goal.goalId) {
      closeTrial()
      return
    }
    const goalLines = lines[goal.goalId]
    const scenario =
      goalLines == null ? null : savingScenario(goal, goalLines, today)
    setTrialGoalId(goal.goalId)
    setAdjustments(
      categoryAdjustments(
        categories,
        scenario?.lines ?? [],
        scenario?.elapsedMonths ?? 1,
      ),
    )
  }

  async function onCreate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (name.trim().length < 1) {
      setFormError('Enter a goal name.')
      return
    }
    if (
      !validTarget(target) ||
      !validCurrency(currency) ||
      !validDate(completion)
    ) {
      setFormError('Check the target, currency, and completion date.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/goals/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          target,
          currency: currency.trim().toUpperCase(),
          completion,
        }),
      })
      if (response.status === 409) {
        setFormError('That goal name is already used.')
        return
      }
      if (!response.ok) {
        setFormError('Check the target, currency, and completion date.')
        return
      }
      setName('')
      setTarget('')
      setCurrency(DEFAULT_CURRENCY)
      setCompletion('')
      await loadGoals()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  function beginEdit(goal: Goal) {
    setFormError('')
    closeTrial()
    setEditingId(goal.goalId)
    setDraftName(goal.name)
    setDraftTarget(goal.target.toFixed(2))
    setDraftCurrency(goal.currency)
    setDraftCompletion(goal.completion)
  }

  function cancelEdit() {
    setEditingId(null)
    setDraftName('')
    setDraftTarget('')
    setDraftCurrency('')
    setDraftCompletion('')
    setFormError('')
  }

  async function onSave(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (editingId == null) {
      return
    }
    setFormError('')
    if (draftName.trim().length < 1) {
      setFormError('Enter a goal name.')
      return
    }
    if (
      !validTarget(draftTarget) ||
      !validCurrency(draftCurrency) ||
      !validDate(draftCompletion)
    ) {
      setFormError('Check the target, currency, and completion date.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/goals/records', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          goalId: editingId,
          name: draftName.trim(),
          target: draftTarget,
          currency: draftCurrency.trim().toUpperCase(),
          completion: draftCompletion,
        }),
      })
      if (response.status === 409) {
        setFormError('That goal name is already used.')
        return
      }
      if (response.status === 404) {
        setFormError('That goal is no longer there.')
        return
      }
      if (!response.ok) {
        setFormError('Check the target, currency, and completion date.')
        return
      }
      cancelEdit()
      await loadGoals()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDelete(goalId: number) {
    if (!window.confirm('Delete this goal?')) {
      return
    }
    setFormError('')
    setSubmitting(true)
    try {
      const response = await apiFetch(`/goals/records?goalId=${goalId}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (response.status === 404) {
        setFormError('That goal is no longer there.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      if (editingId === goalId) {
        cancelEdit()
      }
      if (trialGoalId === goalId) {
        closeTrial()
      }
      await loadGoals()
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

  const figuresReady =
    figureSet != null &&
    figureSet.goals === goals &&
    figureSet.transactions === transactions &&
    figureSet.wallets === wallets &&
    figureSet.today === today
  const figures = figuresReady ? figureSet.figures : {}
  const lines = figuresReady ? figureSet.lines : {}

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
      <section className="bg-card mx-auto w-full min-w-0 max-w-6xl flex-1 px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h1 className="text-base font-bold tracking-tight">Goals</h1>
        <div className="border-border bg-muted/30 mt-4 border px-4 py-3">
          <ul className="text-muted-foreground space-y-1.5 text-sm leading-snug">
            <li>
              <span className="text-foreground font-medium">Already saved.</span>{' '}
              The money already in your wallets counts, converted into this
              goal’s currency.
            </li>
            <li>
              <span className="text-foreground font-medium">Reached.</span> If
              that amount is at least the target, the goal is reached.
            </li>
            <li>
              <span className="text-foreground font-medium">Still short.</span>{' '}
              The chance extends what you have saved since creating the goal
              across the days left until the completion date. Money already in
              the wallets is not added a second time.
            </li>
          </ul>
        </div>
        <form
          className="mt-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-5 [&>*]:min-w-0"
          onSubmit={onCreate}
        >
          <Field label="Name" htmlFor="goal-name">
            <Input
              id="goal-name"
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Target amount" htmlFor="goal-target">
            <Input
              id="goal-target"
              inputMode="decimal"
              value={target}
              onChange={(event) =>
                setTarget(sanitizeMoneyInput(event.target.value))
              }
            />
          </Field>
          <Field label="Currency" htmlFor="goal-currency">
            <Select
              id="goal-currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {currencySelectOptions(currency).map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Completion" htmlFor="goal-completion">
            <Input
              id="goal-completion"
              type="date"
              value={completion}
              onChange={(event) => setCompletion(event.target.value)}
            />
          </Field>
          <Button
            type="submit"
            className="h-12 text-base lg:h-10 lg:text-sm"
            disabled={submitting}
          >
            Add goal
          </Button>
        </form>
        <FormError message={formError} className="mt-4" />
        {goals.length === 0 ? (
          <p className="text-muted-foreground mt-6 text-sm">No goals yet.</p>
        ) : (
          <ul className="mt-6">
            {goals.map((goal) => {
              const progress = figures[goal.goalId]
              const goalLines = lines[goal.goalId]
              const scenario =
                goalLines == null
                  ? null
                  : savingScenario(
                      goal,
                      goalLines,
                      today,
                      trialGoalId === goal.goalId
                        ? adjustments.map((line) => ({
                            direction: line.direction,
                            amount: amountOf(line.amount),
                          }))
                        : undefined,
                    )
              const trialOpen = trialGoalId === goal.goalId
              const anotherTrial =
                trialGoalId != null && trialGoalId !== goal.goalId
              return (
                <li
                  key={goal.goalId}
                  className="border-border border-t py-8 first:border-t-0"
                >
                  {editingId === goal.goalId ? (
                    <form
                      className="grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-5 [&>*]:min-w-0"
                      onSubmit={onSave}
                    >
                      <Field label="Name" htmlFor={`edit-name-${goal.goalId}`}>
                        <Input
                          id={`edit-name-${goal.goalId}`}
                          value={draftName}
                          maxLength={40}
                          autoFocus
                          onChange={(event) => setDraftName(event.target.value)}
                        />
                      </Field>
                      <Field
                        label="Target amount"
                        htmlFor={`edit-target-${goal.goalId}`}
                      >
                        <Input
                          id={`edit-target-${goal.goalId}`}
                          inputMode="decimal"
                          value={draftTarget}
                          onChange={(event) =>
                            setDraftTarget(
                              sanitizeMoneyInput(event.target.value),
                            )
                          }
                        />
                      </Field>
                      <Field
                        label="Currency"
                        htmlFor={`edit-currency-${goal.goalId}`}
                      >
                        <Select
                          id={`edit-currency-${goal.goalId}`}
                          value={draftCurrency}
                          onChange={(event) =>
                            setDraftCurrency(event.target.value)
                          }
                        >
                          {currencySelectOptions(draftCurrency).map((code) => (
                            <option key={code} value={code}>
                              {code}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field
                        label="Completion"
                        htmlFor={`edit-completion-${goal.goalId}`}
                      >
                        <Input
                          id={`edit-completion-${goal.goalId}`}
                          type="date"
                          value={draftCompletion}
                          onChange={(event) =>
                            setDraftCompletion(event.target.value)
                          }
                        />
                      </Field>
                      <div className="flex items-center gap-4">
                        <Button
                          type="submit"
                          className="h-12 text-base lg:h-10 lg:text-sm"
                          disabled={submitting}
                        >
                          Save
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
                  ) : anotherTrial ? (
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold tracking-tight">
                          {goal.name}
                        </p>
                        <p className="text-muted-foreground mt-1 text-sm tabular-nums">
                          {goal.currency === '' || goal.completion === ''
                            ? 'Add a currency and a completion date.'
                            : progress === 'unavailable'
                              ? 'Exchange rates are unavailable.'
                              : progress == null
                                ? `${goal.currency} · ${goal.completion}`
                                : `${money(progress.saved, goal.currency)} of ${money(goal.target, goal.currency)}`}
                        </p>
                      </div>
                      {goal.currency === '' || goal.completion === '' ? null : (
                        <div className="group relative shrink-0">
                          <Button
                            type="button"
                            className="h-10"
                            onClick={() => openTrial(goal)}
                          >
                            Scenario
                          </Button>
                          <HoverNote className="top-full right-0 mt-2">
                            Preview how changing monthly savings or spending
                            would affect this goal—without saving changes.
                          </HoverNote>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="min-w-0 flex-1 truncate text-base font-bold tracking-tight">
                          {goal.name}
                        </h2>
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            type="button"
                            className="h-10"
                            aria-label={`Edit ${goal.name}`}
                            onClick={() => beginEdit(goal)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            className="bg-destructive hover:bg-destructive/90 h-10 text-white"
                            disabled={submitting}
                            onClick={() => onDelete(goal.goalId)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                      <p className="text-muted-foreground mt-1 text-sm">
                        {goal.currency === '' || goal.completion === ''
                          ? 'Add a currency and a completion date.'
                          : `${goal.currency} · ${goal.completion}`}
                      </p>
                      {goal.currency === '' ||
                      goal.completion === '' ? null : progress ===
                        'unavailable' ? (
                        <p className="text-muted-foreground mt-2 text-sm">
                          Exchange rates are unavailable.
                        </p>
                      ) : progress == null ? null : (
                        <>
                          <p className="mt-2 text-sm break-all tabular-nums sm:break-normal">
                            {money(progress.saved, goal.currency)} of{' '}
                            {money(goal.target, goal.currency)}
                          </p>
                          <div
                            role="meter"
                            aria-label={`${goal.name} likelihood`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(
                              progress.likelihood * 100,
                            )}
                            className="bg-muted mt-2 h-2 w-full"
                          >
                            <div
                              className="bg-foreground h-2"
                              style={{
                                width: `${progress.likelihood * 100}%`,
                              }}
                            />
                          </div>
                          <p className="mt-2 text-sm">
                            {progress.reached
                              ? 'Reached'
                              : progress.deadlinePassed
                                ? 'Deadline passed'
                                : `${percent(progress.likelihood)} likely`}
                          </p>
                          {trialOpen ? null : (
                            <dl className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                              <GoalStat
                                label="Money in"
                                hint="Money that came into your wallets after you made this goal, up to today. Money you already had before that is not counted here."
                              >
                                {money(progress.income, goal.currency)}
                              </GoalStat>
                              <GoalStat
                                label="Money out"
                                hint="Money that left your wallets after you made this goal, up to today. The minus sign means it went out."
                                valueClassName="text-destructive"
                              >
                                {money(-progress.expenditure, goal.currency)}
                              </GoalStat>
                              <GoalStat
                                label="Left from money in"
                                hint="Out of the money that came in after you made this goal, this is how much you still have. 40% means you kept 40 out of every 100 that came in."
                              >
                                {progress.savingsRate == null
                                  ? '—'
                                  : percent(progress.savingsRate)}
                              </GoalStat>
                              {progress.reached ? null : (
                                <GoalStat
                                  label="Needed each month"
                                  hint="How much extra to put aside every month so you have enough by the date you picked."
                                >
                                  {progress.requiredMonthly == null
                                    ? '—'
                                    : money(
                                        progress.requiredMonthly,
                                        goal.currency,
                                      )}
                                </GoalStat>
                              )}
                              {progress.reached ? null : (
                                <GoalStat
                                  label="Expected at the deadline"
                                  hint="A guess of how much you will have on the date you picked, if you keep saving the same way you have since you made this goal."
                                  wide
                                >
                                  {money(progress.projected, goal.currency)}
                                </GoalStat>
                              )}
                            </dl>
                          )}
                        </>
                      )}
                      {goal.currency === '' || goal.completion === '' ? null : (
                        <div
                          className={
                            trialOpen
                              ? 'border-border bg-muted/40 -mx-5 mt-6 border-y px-5 py-5'
                              : 'mt-4'
                          }
                        >
                          <div
                            className={
                              trialOpen
                                ? 'flex items-center justify-between gap-4'
                                : undefined
                            }
                          >
                            {trialOpen ? (
                              <h3 className="text-base font-bold tracking-tight">
                                Scenario
                              </h3>
                            ) : null}
                            <div className="group relative">
                              <Button
                                type="button"
                                variant={trialOpen ? 'outline' : 'default'}
                                className="h-10"
                                onClick={() => openTrial(goal)}
                              >
                                {trialOpen ? 'Close' : 'Scenario'}
                              </Button>
                              {trialOpen ? null : (
                                <HoverNote className="top-full left-0 mt-2">
                                  Preview how changing monthly savings or
                                  spending would affect this goal—without saving
                                  changes.
                                </HoverNote>
                              )}
                            </div>
                          </div>
                          {trialGoalId !== goal.goalId ? null : scenario ==
                            null ? (
                            <p className="text-muted-foreground mt-3 text-sm">
                              Exchange rates are unavailable.
                            </p>
                          ) : scenario.base.deadlinePassed ||
                            scenario.days === 0 ? (
                            <p className="mt-3 text-sm">
                              The completion date does not leave any days to
                              adjust.
                            </p>
                          ) : (
                            <>
                              <p className="mt-4 text-sm break-all tabular-nums sm:break-normal">
                                Projected{' '}
                                {money(
                                  scenario.outcome.projected,
                                  goal.currency,
                                )}
                              </p>
                              <p className="mt-1 text-sm">
                                {scenario.outcome.reached
                                  ? 'Reached'
                                  : scenario.outcome.deadlinePassed
                                    ? 'Deadline passed'
                                    : `${percent(scenario.outcome.likelihood)} likely`}
                              </p>
                              <div className="border-border mt-4 grid grid-cols-1 gap-y-6 border-t pt-4 lg:grid-cols-2 lg:gap-x-0 lg:gap-y-0">
                                {(['in', 'out'] as const).map((direction) => {
                                  const column = adjustments.filter(
                                    (line) => line.direction === direction,
                                  )
                                  const outgoing = direction === 'out'
                                  return (
                                    <div
                                      key={direction}
                                      className={`min-w-0 ${outgoing ? 'lg:border-border lg:border-l lg:pl-6' : 'lg:pr-6'}`}
                                    >
                                      <p
                                        className={`text-sm font-medium ${outgoing ? 'text-destructive' : ''}`}
                                      >
                                        {outgoing ? 'Monthly expense' : 'Monthly income'}
                                      </p>
                                      {column.length === 0 ? (
                                        <p className="text-muted-foreground mt-3 text-sm">
                                          None
                                        </p>
                                      ) : (
                                        <ul>
                                          {column.map((line) => (
                                            <li
                                              key={line.key}
                                              className="border-b py-3"
                                            >
                                              <AmountSlider
                                                id={`adjust-${line.key}`}
                                                category={line.category}
                                                tone={line.direction}
                                                max={line.ceiling}
                                                value={line.amount}
                                                onAmount={(value) =>
                                                  setAdjustments((current) =>
                                                    current.map((item) =>
                                                      item.key === line.key
                                                        ? {
                                                            ...item,
                                                            amount: value,
                                                          }
                                                        : item,
                                                    ),
                                                  )
                                                }
                                              />
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </main>
  )
}
