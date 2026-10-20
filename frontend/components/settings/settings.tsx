'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import type { CategoryRule } from '@monledger/shared/schema/index'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { apiFetch } from '@/lib/api'

export function Settings() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [rules, setRules] = useState<CategoryRule[]>([])
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('')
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
        const body = (await response.json()) as { username: string }
        if (cancelled) {
          return
        }
        setUsername(body.username)
        await loadRules()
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

  async function onCreate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    if (keyword.trim().length < 1 || category.trim().length < 1) {
      setFormError('Enter a keyword and a category.')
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
      if (!response.ok) {
        setFormError('Something went wrong. Try again.')
        return
      }
      setKeyword('')
      setCategory('')
      await loadRules()
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function onDelete(ruleId: number) {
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
        <h1 className="text-sm font-medium">Settings</h1>
        <p className="text-muted-foreground mt-3 text-sm">
          If a remark contains the keyword, that category is used.
        </p>
        <form
          className="mt-4 grid items-end gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0"
          onSubmit={onCreate}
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
            <Input
              id="rule-category"
              value={category}
              maxLength={40}
              onChange={(event) => setCategory(event.target.value)}
            />
          </Field>
          <Button
            type="submit"
            className="h-12 text-base lg:h-10 lg:text-sm"
            disabled={submitting}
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
                <button
                  type="button"
                  className="text-destructive inline-flex min-h-11 shrink-0 items-center text-sm font-medium underline-offset-4 hover:underline"
                  disabled={submitting}
                  onClick={() => onDelete(rule.ruleId)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
