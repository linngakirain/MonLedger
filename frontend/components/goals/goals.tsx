'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Goal, Transaction, Wallet } from '@monledger/shared/schema/index'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { apiUrl } from '@/lib/api'
import { formatMoney, transactionAmount } from '@/lib/format'
import { goalProgress } from '@/components/goals/progress'

function money(amount: number, currency: string) {
  return `${formatMoney(amount)} ${currency}`
}

function percent(rate: number) {
  return `${Math.round(rate * 100)}%`
}

export function Goals() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [goals, setGoals] = useState<Goal[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [today, setToday] = useState('')
  const [figureSet, setFigureSet] = useState<{
    goals: Goal[]
    transactions: Transaction[]
    wallets: Wallet[]
    today: string
    figures: Record<number, ReturnType<typeof goalProgress> | 'unavailable'>
  } | null>(null)
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [currency, setCurrency] = useState('')
  const [completion, setCompletion] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftTarget, setDraftTarget] = useState('')
  const [draftCurrency, setDraftCurrency] = useState('')
  const [draftCompletion, setDraftCompletion] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function loadGoals() {
    const [goalResponse, transactionResponse, walletResponse] =
      await Promise.all([
        fetch(apiUrl('/goals/records'), { credentials: 'include' }),
        fetch(apiUrl('/transactions?all=1'), { credentials: 'include' }),
        fetch(apiUrl('/wallets'), { credentials: 'include' }),
      ])
    if (
      goalResponse.status === 403 ||
      transactionResponse.status === 403 ||
      walletResponse.status === 403
    ) {
      router.replace('/')
      return
    }
    if (!goalResponse.ok || !transactionResponse.ok || !walletResponse.ok) {
      setFormError('Something went wrong. Try again.')
      return
    }
    setGoals((await goalResponse.json()) as Goal[])
    setTransactions((await transactionResponse.json()) as Transaction[])
    setWallets((await walletResponse.json()) as Wallet[])
  }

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
        const now = new Date()
        const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
        setToday(local.toISOString().slice(0, 10))
        setUsername(body.username)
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
        const next: Record<
          number,
          ReturnType<typeof goalProgress> | 'unavailable'
        > = {}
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
            next[goal.goalId] = goalProgress(goal, rows, today)
          }
        }

        if (items.length > 0) {
          let amounts: (number | null)[] = []
          let failed = false
          for (let start = 0; start < items.length; start += 5000) {
            const response = await fetch(apiUrl('/rates'), {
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
              next[goal.goalId] = goalProgress(goal, rows, today)
            }
          }
        }

        if (!cancelled) {
          setFigureSet({ goals, transactions, wallets, today, figures: next })
        }
      } catch {
        if (cancelled) {
          return
        }
        const next: Record<
          number,
          ReturnType<typeof goalProgress> | 'unavailable'
        > = {}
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
          next[goal.goalId] = foreign
            ? 'unavailable'
            : goalProgress(goal, transactions, today)
        }
        setFigureSet({ goals, transactions, wallets, today, figures: next })
      }
    }
    void convertGoals()
    return () => {
      cancelled = true
    }
  }, [goals, transactions, wallets, today])

  function validTarget(value: string) {
    return /^\d{1,8}(\.\d{1,2})?$/.test(value) && Number(value) > 0
  }

  function validCurrency(value: string) {
    return /^[A-Za-z]{3}$/.test(value)
  }

  function validDate(value: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value)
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
      const response = await fetch(apiUrl('/goals/records'), {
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
      setCurrency('')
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
      const response = await fetch(apiUrl('/goals/records'), {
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
      const response = await fetch(apiUrl(`/goals/records?goalId=${goalId}`), {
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

  const figures =
    figureSet != null &&
    figureSet.goals === goals &&
    figureSet.transactions === transactions &&
    figureSet.wallets === wallets &&
    figureSet.today === today
      ? figureSet.figures
      : {}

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
        <h1 className="mt-4 text-sm font-medium">Goals</h1>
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
          <Field label="Target" htmlFor="goal-target">
            <Input
              id="goal-target"
              inputMode="decimal"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>
          <Field label="Currency" htmlFor="goal-currency">
            <Input
              id="goal-currency"
              value={currency}
              maxLength={3}
              autoCapitalize="characters"
              onChange={(event) => setCurrency(event.target.value)}
            />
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
              return (
                <li key={goal.goalId} className="border-b py-4">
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
                        label="Target"
                        htmlFor={`edit-target-${goal.goalId}`}
                      >
                        <Input
                          id={`edit-target-${goal.goalId}`}
                          inputMode="decimal"
                          value={draftTarget}
                          onChange={(event) =>
                            setDraftTarget(event.target.value)
                          }
                        />
                      </Field>
                      <Field
                        label="Currency"
                        htmlFor={`edit-currency-${goal.goalId}`}
                      >
                        <Input
                          id={`edit-currency-${goal.goalId}`}
                          value={draftCurrency}
                          maxLength={3}
                          autoCapitalize="characters"
                          onChange={(event) =>
                            setDraftCurrency(event.target.value)
                          }
                        />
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
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-1">
                        <h2 className="max-w-full min-w-0 truncate text-sm font-medium">
                          {goal.name}
                        </h2>
                        <button
                          type="button"
                          aria-label={`Edit ${goal.name}`}
                          className="inline-flex size-11 cursor-pointer items-center justify-center"
                          onClick={() => beginEdit(goal)}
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
                        <button
                          type="button"
                          className="text-destructive inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline-offset-4 hover:underline"
                          disabled={submitting}
                          onClick={() => onDelete(goal.goalId)}
                        >
                          Delete
                        </button>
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
                            <span className="text-muted-foreground ml-2 text-xs tracking-[0.14em] uppercase">
                              Fixme
                            </span>
                          </p>
                          <dl className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                            <div className="min-w-0 border-b py-3">
                              <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                                In
                              </dt>
                              <dd className="mt-1 text-sm tabular-nums">
                                {money(progress.income, goal.currency)}
                              </dd>
                            </div>
                            <div className="min-w-0 border-b py-3">
                              <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                                Out
                              </dt>
                              <dd className="text-destructive mt-1 text-sm tabular-nums">
                                {money(-progress.expenditure, goal.currency)}
                              </dd>
                            </div>
                            <div className="min-w-0 border-b py-3">
                              <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                                Savings rate
                              </dt>
                              <dd className="mt-1 text-sm tabular-nums">
                                {progress.savingsRate == null
                                  ? '—'
                                  : percent(progress.savingsRate)}
                              </dd>
                            </div>
                            <div className="min-w-0 border-b py-3">
                              <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                                Required monthly
                              </dt>
                              <dd className="mt-1 text-sm break-all tabular-nums sm:break-normal">
                                {progress.requiredMonthly == null
                                  ? '—'
                                  : money(
                                      progress.requiredMonthly,
                                      goal.currency,
                                    )}
                              </dd>
                            </div>
                            <div className="min-w-0 border-b py-3 sm:col-span-2 lg:col-span-2">
                              <dt className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                                Projected
                              </dt>
                              <dd className="mt-1 text-sm break-all tabular-nums sm:break-normal">
                                {money(progress.projected, goal.currency)}
                              </dd>
                            </div>
                          </dl>
                        </>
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
