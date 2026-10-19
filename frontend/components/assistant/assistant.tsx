'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { apiFetch } from '@/lib/api'

export function Assistant() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [question, setQuestion] = useState('')
  const [month, setMonth] = useState('')
  const [today, setToday] = useState('')
  const [reply, setReply] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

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
        const now = new Date()
        const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
        setToday(local.toISOString().slice(0, 10))
        setMonth(local.toISOString().slice(0, 7))
        setUsername(body.username)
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

  async function onAsk(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    setReply('')
    setSubmitting(true)
    try {
      const response = await apiFetch('/assistant/ask', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, month, today }),
      })
      const body = (await response.json().catch(() => null)) as {
        reply?: string
      } | null
      if (body?.reply) {
        setReply(body.reply)
        if (!response.ok) {
          setFormError(body.reply)
          setReply('')
        }
        return
      }
      setFormError('Something went wrong. Try again.')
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
      <section className="bg-card mx-auto w-full min-w-0 max-w-6xl flex-1 px-5 py-6">
        <h1 className="text-sm font-medium">Assistant</h1>
        <p className="text-muted-foreground mt-3 text-sm">
          Ask about this month’s in and out, a category total, or whether a goal
          is on track.
        </p>
        <div className="border-border bg-muted/40 -mx-5 mt-6 border-y px-5 py-5">
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={onAsk}
          >
            <div className="min-w-0 flex-1">
              <Field label="Question" htmlFor="assistant-question">
                <Input
                  id="assistant-question"
                  value={question}
                  maxLength={200}
                  onChange={(event) => setQuestion(event.target.value)}
                />
              </Field>
            </div>
            <Button
              type="submit"
              className="h-12 text-base sm:h-10 sm:text-sm"
              disabled={submitting || month === '' || today === ''}
            >
              Ask
            </Button>
          </form>
          <FormError message={formError} className="mt-4" />
          {reply !== '' ? <p className="mt-6 text-sm">{reply}</p> : null}
        </div>
      </section>
    </main>
  )
}
