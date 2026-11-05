'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type {
  Category,
  CategoryKind,
  CategoryRule,
  Wallet,
} from '@monledger/shared/schema/index'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'
import { formatMoney } from '@/lib/format'
import {
  DEFAULT_CURRENCY,
  currencySelectOptions,
  isSupportedCurrency,
} from '@monledger/shared/ledger/currencies'

type SettingsView = 'home' | 'rules' | 'categories' | 'wallets'

export function Settings() {
  const router = useRouter()
  const [view, setView] = useState<SettingsView>('home')
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [displayCurrency, setDisplayCurrency] = useState<string>(DEFAULT_CURRENCY)
  const [draftDisplayCurrency, setDraftDisplayCurrency] = useState<string>(
    DEFAULT_CURRENCY,
  )
  const [rules, setRules] = useState<CategoryRule[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newCategoryKind, setNewCategoryKind] =
    useState<CategoryKind>('expense')
  const [categoryEditMode, setCategoryEditMode] = useState(false)
  const [draftCategories, setDraftCategories] = useState<Category[]>([])
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [walletName, setWalletName] = useState('')
  const [walletCurrency, setWalletCurrency] = useState<string>(DEFAULT_CURRENCY)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function loadRules() {
    const response = await apiFetch('/rules', { credentials: 'include' })
    if (response.status === 403) {
      router.replace('/')
      return
    }
    if (!response.ok) {
      setFormError('Something went wrong. Try again.')
      return
    }
    setRules((await response.json()) as CategoryRule[])
  }

  async function loadCategories() {
    const response = await apiFetch('/categories', { credentials: 'include' })
    if (response.status === 403) {
      router.replace('/')
      return
    }
    if (!response.ok) {
      setFormError('Something went wrong. Try again.')
      return
    }
    const items = (await response.json()) as Category[]
    setCategories(items)
    setCategory((current) =>
      current.length > 0 && items.some((item) => item.name === current)
        ? current
        : (items[0]?.name ?? ''),
    )
  }

  async function loadWallets() {
    const response = await apiFetch('/wallets', { credentials: 'include' })
    if (response.status === 403) {
      router.replace('/')
      return
    }
    if (!response.ok) {
      setFormError('Something went wrong. Try again.')
      return
    }
    setWallets((await response.json()) as Wallet[])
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
        const nextCurrency = isSupportedCurrency(body.displayCurrency)
          ? body.displayCurrency
          : DEFAULT_CURRENCY
        setUsername(body.username)
        setDisplayCurrency(nextCurrency)
        setDraftDisplayCurrency(nextCurrency)
        await Promise.all([loadRules(), loadCategories(), loadWallets()])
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

  async function onCreateRule(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (keyword.trim().length < 1 || category.trim().length < 1) {
      setFormError('Enter a keyword and choose a category.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          keyword: keyword.trim(),
          category: category.trim(),
        }),
      })
      if (response.status === 409) {
        setFormError('That keyword is already used.')
        return
      }
      if (response.status === 400) {
        setFormError('Choose a category from your category list.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setKeyword('')
      await loadRules()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDeleteRule(ruleId: number) {
    setFormError('')
    setSubmitting(true)
    try {
      const response = await apiFetch(`/rules?ruleId=${ruleId}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (response.status === 404) {
        setFormError('That rule is no longer there.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      await loadRules()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onCreateCategory(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    const name = newCategory.trim()
    if (name.length < 1) {
      setFormError('Enter a category name.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, kind: newCategoryKind }),
      })
      if (response.status === 409) {
        setFormError('That category already exists.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setNewCategory('')
      setNewCategoryKind('expense')
      await loadCategories()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDeleteCategory(name: string) {
    setFormError('')
    setSubmitting(true)
    try {
      const response = await apiFetch(
        `/categories?name=${encodeURIComponent(name)}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      )
      if (response.status === 404) {
        setFormError('That category is no longer there.')
        return false
      }
      if (response.status === 409) {
        const body = (await response.json().catch(() => null)) as {
          message?: string
        } | null
        setFormError(
          body?.message ??
            'Remove keyword rules that use this category first.',
        )
        return false
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return false
      }
      await Promise.all([loadCategories(), loadRules()])
      return true
    } catch {
      setFormError('The server could not be reached.')
      return false
    } finally {
      setSubmitting(false)
    }
  }

  function openView(next: SettingsView) {
    setFormError('')
    setCategoryEditMode(false)
    setDraftCategories([])
    setView(next)
  }

  async function onCreateWallet(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = walletName.trim()
    setFormError('')
    if (name.length < 1) {
      setFormError('Enter a wallet name.')
      return
    }
    if (!isSupportedCurrency(walletCurrency)) {
      setFormError('Choose a currency from the list.')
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
          currency: walletCurrency,
        }),
      })
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setWalletName('')
      setWalletCurrency(DEFAULT_CURRENCY)
      await loadWallets()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDeleteWallet(walletId: number) {
    if (!window.confirm('Delete this wallet?')) {
      return
    }
    if (!window.confirm('This cannot be undone. Delete permanently?')) {
      return
    }
    setFormError('')
    setSubmitting(true)
    try {
      const response = await apiFetch(`/wallets?walletId=${walletId}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (response.status === 409) {
        setFormError('Remove this wallet’s transactions first.')
        return
      }
      if (response.status === 404) {
        setFormError('That wallet is no longer there.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      await loadWallets()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  function startCategoryEdit() {
    setFormError('')
    setDraftCategories(categories.map((item) => ({ ...item })))
    setCategoryEditMode(true)
  }

  function categoryDraftDirty() {
    if (draftCategories.length !== categories.length) {
      return true
    }
    return draftCategories.some((item) => {
      const original = categories.find((row) => row.name === item.name)
      return original == null || original.kind !== item.kind
    })
  }

  function toggleDraftKind(name: string) {
    setDraftCategories((current) =>
      current.map((item) =>
        item.name === name
          ? {
              ...item,
              kind: item.kind === 'income' ? 'expense' : 'income',
            }
          : item,
      ),
    )
  }

  function finishCategoryEdit() {
    if (categoryDraftDirty()) {
      if (
        !window.confirm(
          'Discard unsaved category type changes?',
        )
      ) {
        return
      }
    }
    setCategoryEditMode(false)
    setDraftCategories([])
    setFormError('')
  }

  async function onSaveCategoryKinds() {
    setFormError('')
    const items = draftCategories.filter((item) => {
      const original = categories.find((row) => row.name === item.name)
      return original != null && original.kind !== item.kind
    })
    if (items.length === 0) {
      setCategoryEditMode(false)
      setDraftCategories([])
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/categories', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          items: items.map((item) => ({
            name: item.name,
            kind: item.kind,
          })),
        }),
      })
      if (response.status === 404) {
        setFormError('A category is no longer there. Reload and try again.')
        return
      }
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      await loadCategories()
      setCategoryEditMode(false)
      setDraftCategories([])
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDeleteCategoryInEdit(name: string) {
    const ok = await onDeleteCategory(name)
    if (ok) {
      setDraftCategories((current) =>
        current.filter((item) => item.name !== name),
      )
    }
  }

  async function onSaveDisplayCurrency(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (!isSupportedCurrency(draftDisplayCurrency)) {
      setFormError('Choose a currency from the list.')
      return
    }
    setSubmitting(true)
    try {
      const response = await apiFetch('/auth/currency', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currency: draftDisplayCurrency }),
      })
      if (!response.ok) {
        setFormError('Could not save default currency.')
        return
      }
      setDisplayCurrency(draftDisplayCurrency)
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
      <section className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {view === 'home' ? (
          <>
            <h1 className="text-base font-bold tracking-tight">Settings</h1>
            <p className="text-muted-foreground mt-1 text-sm font-medium">
              Defaults and ledger setup
            </p>
            <form
              className="border-border bg-muted/30 mt-6 space-y-3 border p-4 sm:p-5"
              onSubmit={onSaveDisplayCurrency}
            >
              <h2 className="text-base font-bold tracking-tight">
                Default currency
              </h2>
              <div className="grid items-end gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto] [&>*]:min-w-0">
                <Select
                  id="display-currency"
                  aria-label="Default currency"
                  value={draftDisplayCurrency}
                  onChange={(event) =>
                    setDraftDisplayCurrency(event.target.value)
                  }
                >
                  {currencySelectOptions(draftDisplayCurrency).map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
                <Button
                  type="submit"
                  className="h-12 w-full text-base sm:w-auto lg:h-10 lg:text-sm"
                  disabled={
                    submitting || draftDisplayCurrency === displayCurrency
                  }
                >
                  Save
                </Button>
              </div>
              <p className="text-muted-foreground text-sm">
                Spending and income summaries convert other wallet currencies
                into this unit using live exchange rates.
              </p>
            </form>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                className="border-border bg-card hover:bg-muted/40 group flex min-h-[7.5rem] flex-col justify-between gap-4 border p-4 text-left transition-colors sm:p-5"
                onClick={() => openView('wallets')}
              >
                <span>
                  <span className="block text-base font-bold tracking-tight">
                    Wallets
                  </span>
                  <span className="text-muted-foreground mt-1.5 block text-sm font-normal leading-snug">
                    Create wallets and open or delete them.
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-muted-foreground self-end text-sm transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  ›
                </span>
              </button>
              <button
                type="button"
                className="border-border bg-card hover:bg-muted/40 group flex min-h-[7.5rem] flex-col justify-between gap-4 border p-4 text-left transition-colors sm:p-5"
                onClick={() => openView('rules')}
              >
                <span>
                  <span className="block text-base font-bold tracking-tight">
                    Keyword–category rules
                  </span>
                  <span className="text-muted-foreground mt-1.5 block text-sm font-normal leading-snug">
                    Auto-pick a category when a remark contains a keyword.
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-muted-foreground self-end text-sm transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  ›
                </span>
              </button>
              <button
                type="button"
                className="border-border bg-card hover:bg-muted/40 group flex min-h-[7.5rem] flex-col justify-between gap-4 border p-4 text-left transition-colors sm:p-5"
                onClick={() => openView('categories')}
              >
                <span>
                  <span className="block text-base font-bold tracking-tight">
                    Categories
                  </span>
                  <span className="text-muted-foreground mt-1.5 block text-sm font-normal leading-snug">
                    Add or remove categories used on transactions.
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-muted-foreground self-end text-sm transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  ›
                </span>
              </button>
            </div>
          </>
        ) : null}

        {view === 'rules' ? (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={() => openView('home')}
            >
              ← Settings
            </Button>
            <h1 className="mt-3 text-base font-bold tracking-tight">
              Keyword–category rules
            </h1>
            <p className="text-muted-foreground mt-1 text-sm font-medium">
              Auto-categorize remarks
            </p>
            <p className="text-muted-foreground mt-3 text-sm font-normal">
              If a remark contains the keyword, that category is used. Categories
              must exist under Categories first.
            </p>
            <form
              className="mt-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0"
              onSubmit={onCreateRule}
            >
              <Field label="Keyword" htmlFor="rule-keyword">
                <Input
                  id="rule-keyword"
                  value={keyword}
                  maxLength={40}
                  onChange={(event) => setKeyword(event.target.value)}
                />
              </Field>
              <Field label="Category" htmlFor="rule-category">
                <Select
                  id="rule-category"
                  value={category}
                  disabled={categories.length === 0}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  <option value="">
                    {categories.length === 0
                      ? 'Add categories first'
                      : 'Select a category'}
                  </option>
                  {categories.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name} ({item.kind})
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                type="submit"
                className="h-12 text-base lg:h-10 lg:text-sm"
                disabled={submitting || categories.length === 0}
              >
                Add rule
              </Button>
            </form>
            <FormError message={formError} className="mt-4" />
            {rules.length === 0 ? (
              <p className="text-muted-foreground mt-6 text-sm">No rules yet.</p>
            ) : (
              <ul className="mt-6">
                {rules.map((rule) => (
                  <li
                    key={rule.ruleId}
                    className="flex items-center justify-between gap-4 border-t py-3 first:border-t-0"
                  >
                    <p className="min-w-0 text-sm break-words">
                      <span className="font-medium">{rule.keyword}</span>
                      <span className="text-muted-foreground">
                        {' '}
                        → {rule.category}
                      </span>
                    </p>
                    <Button
                      type="button"
                      className="bg-destructive hover:bg-destructive/90 h-10 shrink-0 text-white"
                      disabled={submitting}
                      onClick={() => onDeleteRule(rule.ruleId)}
                    >
                      Delete
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}

        {view === 'categories' ? (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={() => openView('home')}
            >
              ← Settings
            </Button>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-bold tracking-tight">
                  Categories
                </h1>
                <p className="text-muted-foreground mt-1 text-sm font-medium">
                  Income and expense labels
                </p>
              </div>
              {categories.length === 0 ? null : (
                <Button
                  type="button"
                  className="h-10"
                  disabled={submitting}
                  onClick={() => {
                    if (categoryEditMode) {
                      finishCategoryEdit()
                      return
                    }
                    startCategoryEdit()
                  }}
                >
                  {categoryEditMode ? 'Done' : 'Edit'}
                </Button>
              )}
            </div>
            <p className="text-muted-foreground mt-3 text-sm font-normal">
              {categoryEditMode
                ? 'Click a category to switch income/expense, then Save.'
                : 'Add categories with a type. Use Edit to move categories between income and expense.'}
            </p>
            {categoryEditMode ? null : (
              <form
                className="mt-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-[1fr_10rem_auto] [&>*]:min-w-0"
                onSubmit={onCreateCategory}
              >
                <Field label="New category" htmlFor="category-name">
                  <Input
                    id="category-name"
                    value={newCategory}
                    maxLength={40}
                    onChange={(event) => setNewCategory(event.target.value)}
                  />
                </Field>
                <Field label="Type" htmlFor="category-kind">
                  <Select
                    id="category-kind"
                    value={newCategoryKind}
                    onChange={(event) =>
                      setNewCategoryKind(event.target.value as CategoryKind)
                    }
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </Select>
                </Field>
                <Button
                  type="submit"
                  className="h-12 text-base lg:h-10 lg:text-sm"
                  disabled={submitting}
                >
                  Add category
                </Button>
              </form>
            )}
            {categoryEditMode ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  className="h-12 text-base lg:h-10 lg:text-sm"
                  disabled={submitting || !categoryDraftDirty()}
                  onClick={() => void onSaveCategoryKinds()}
                >
                  Save
                </Button>
                <p className="text-muted-foreground text-sm">
                  Unsaved type changes stay local until Save.
                </p>
              </div>
            ) : null}
            <FormError message={formError} className="mt-4" />
            {(() => {
              const rows = categoryEditMode ? draftCategories : categories
              const expense = rows
                .filter((item) => item.kind === 'expense')
                .sort((a, b) => a.name.localeCompare(b.name))
              const income = rows
                .filter((item) => item.kind === 'income')
                .sort((a, b) => a.name.localeCompare(b.name))
              function column(title: string, items: Category[]) {
                return (
                  <div className="border-border min-w-0 border p-3">
                    <h2 className="text-muted-foreground text-xs tracking-[0.14em] uppercase">
                      {title}
                    </h2>
                    {items.length === 0 ? (
                      <p className="text-muted-foreground mt-3 text-sm">
                        None
                      </p>
                    ) : (
                      <ul className="mt-3">
                        {items.map((item) => (
                          <li
                            key={item.name}
                            className={`border-t py-3 first:border-t-0 ${
                              categoryEditMode
                                ? 'hover:bg-muted/50 cursor-pointer'
                                : ''
                            }`}
                            onClick={() => {
                              if (categoryEditMode) {
                                toggleDraftKind(item.name)
                              }
                            }}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="min-w-0 text-sm break-words font-medium">
                                {item.name}
                              </p>
                              {categoryEditMode ? (
                                <button
                                  type="button"
                                  aria-label={`Delete ${item.name}`}
                                  className="text-destructive inline-flex size-9 shrink-0 items-center justify-center text-lg leading-none"
                                  disabled={submitting}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    void onDeleteCategoryInEdit(item.name)
                                  }}
                                >
                                  ×
                                </button>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              }
              if (rows.length === 0) {
                return (
                  <p className="text-muted-foreground mt-6 text-sm">
                    No categories yet.
                  </p>
                )
              }
              return (
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {column('Expense', expense)}
                  {column('Income', income)}
                </div>
              )
            })()}
          </>
        ) : null}

        {view === 'wallets' ? (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={() => openView('home')}
            >
              ← Settings
            </Button>
            <h1 className="mt-3 text-base font-bold tracking-tight">Wallets</h1>
            <p className="text-muted-foreground mt-1 text-sm font-medium">
              Accounts and balances
            </p>
            <p className="text-muted-foreground mt-3 text-sm font-normal">
              Create a wallet here. Open one to rename, change currency, or
              review its ledger.
            </p>
            <form
              className="mt-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-[1fr_8rem_auto] [&>*]:min-w-0"
              onSubmit={onCreateWallet}
            >
              <Field label="Wallet name" htmlFor="settings-wallet-name">
                <Input
                  id="settings-wallet-name"
                  value={walletName}
                  maxLength={40}
                  onChange={(event) => setWalletName(event.target.value)}
                />
              </Field>
              <Field label="Currency" htmlFor="settings-wallet-currency">
                <Select
                  id="settings-wallet-currency"
                  value={walletCurrency}
                  onChange={(event) => setWalletCurrency(event.target.value)}
                >
                  {currencySelectOptions(walletCurrency).map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                type="submit"
                className="h-12 text-base lg:h-10 lg:text-sm"
                disabled={submitting}
              >
                Add wallet
              </Button>
            </form>
            <FormError message={formError} className="mt-4" />
            {wallets.length === 0 ? (
              <p className="text-muted-foreground mt-6 text-sm">
                No wallets yet.
              </p>
            ) : (
              <ul className="mt-6">
                {wallets.map((wallet) => (
                  <li
                    key={wallet.walletId}
                    className="flex flex-wrap items-center justify-between gap-3 border-t py-3 first:border-t-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">
                        {wallet.name}
                      </p>
                      <p className="text-muted-foreground mt-1 text-sm tabular-nums">
                        {formatMoney(wallet.balance)} {wallet.currency}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/wallets/${wallet.walletId}`}
                        className="bg-primary text-primary-foreground hover:bg-primary/80 inline-flex h-10 items-center px-3 text-sm font-medium"
                      >
                        Open
                      </Link>
                      <Button
                        type="button"
                        className="bg-destructive hover:bg-destructive/90 h-10 text-white"
                        disabled={submitting}
                        onClick={() => void onDeleteWallet(wallet.walletId)}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </section>
    </main>
  )
}
