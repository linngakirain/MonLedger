'use client'

import { useEffect, useMemo, useState, type SubmitEvent } from 'react'
import { signOut as endSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import type {
  AssistantPresentation,
  Goal,
} from '@monledger/shared/schema/index'
import { AssistantPresentationView } from '@/components/assistant/assistant-presentation'
import { AccountHeader } from '@/components/account-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Select } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'

type Mode = 'numbers' | 'advice'

type AssistantTurn = {
  id: string
  mode: Mode
  question: string
  goalName?: string
  reply: string
  presentation?: AssistantPresentation
  at: string
}

type StoredChat = {
  username: string
  mode: Mode
  goalName: string
  numbers: AssistantTurn[]
  advice: AssistantTurn[]
}

const MAX_TURNS = 20

function storageKey(username: string) {
  return `monledger:assistant:${username}`
}

function normalizeTurns(value: unknown): AssistantTurn[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter(
    (item): item is AssistantTurn =>
      item != null &&
      typeof item === 'object' &&
      typeof (item as AssistantTurn).id === 'string' &&
      typeof (item as AssistantTurn).question === 'string' &&
      typeof (item as AssistantTurn).reply === 'string',
  )
}

function loadStoredChat(username: string): StoredChat | null {
  try {
    const raw = sessionStorage.getItem(storageKey(username))
    if (raw == null || raw === '') {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<StoredChat> & {
      turns?: AssistantTurn[]
    }
    if (parsed.username !== username) {
      return null
    }
    // Migrate older single-list shape into numbers (legacy mixed history).
    if (Array.isArray(parsed.turns) && parsed.numbers == null) {
      const legacy = normalizeTurns(parsed.turns)
      return {
        username,
        mode: parsed.mode === 'advice' ? 'advice' : 'numbers',
        goalName: parsed.goalName ?? '',
        numbers: legacy
          .filter((turn) => turn.mode !== 'advice')
          .slice(-MAX_TURNS),
        advice: legacy
          .filter((turn) => turn.mode === 'advice')
          .slice(-MAX_TURNS),
      }
    }
    return {
      username,
      mode: parsed.mode === 'advice' ? 'advice' : 'numbers',
      goalName: parsed.goalName ?? '',
      numbers: normalizeTurns(parsed.numbers).slice(-MAX_TURNS),
      advice: normalizeTurns(parsed.advice).slice(-MAX_TURNS),
    }
  } catch {
    return null
  }
}

function saveStoredChat(payload: StoredChat) {
  try {
    sessionStorage.setItem(
      storageKey(payload.username),
      JSON.stringify(payload),
    )
  } catch {
    /* quota / private mode */
  }
}

function clearStoredChat(username: string) {
  try {
    sessionStorage.removeItem(storageKey(username))
  } catch {
    /* ignore */
  }
}

function AskIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 12.5V3.5" />
      <path d="M4.5 7 8 3.5 11.5 7" />
    </svg>
  )
}

function WaitingIcon() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center gap-0.5 text-base leading-none tracking-widest"
    >
      <span className="animate-pulse [animation-delay:0ms]">.</span>
      <span className="animate-pulse [animation-delay:150ms]">.</span>
      <span className="animate-pulse [animation-delay:300ms]">.</span>
    </span>
  )
}

function NumbersModeIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M3 12.5V8M6.5 12.5V5M10 12.5V7.5M13 12.5V3.5" />
    </svg>
  )
}

function AdviceModeIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  )
}

const NUMBERS_MODE_BLURB =
  'Look up in and out, category totals, wallet balances, top spending, spend vs last month, or goal progress.'
const ADVICE_MODE_BLURB =
  'Ask how to reach a saving goal. Answers use your goal progress and recent spending—not a raw ledger dump.'

const NUMBERS_CHIPS = [
  'In & out this month',
  'Top categories',
  'Wallet balances',
  'Spend vs last month',
] as const

const ADVICE_CHIPS = [
  'Am I on track?',
  'What should I cut?',
  'How much do I need monthly?',
] as const

function monthLabelFromYm(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return month
  }
  const date = new Date(`${month}-01T12:00:00`)
  if (Number.isNaN(date.getTime())) {
    return month
  }
  return date.toLocaleString(undefined, { month: 'long', year: 'numeric' })
}

function provenanceForTurn(turn: AssistantTurn, sessionMonth: string) {
  const presentation = turn.presentation
  if (presentation == null) {
    return `Based on ${monthLabelFromYm(sessionMonth)}`
  }
  if (presentation.kind === 'month_summary') {
    return `Based on ${presentation.monthLabel} · ${presentation.currency}`
  }
  if (presentation.kind === 'category_total') {
    return `Based on ${presentation.monthLabel} · ${presentation.currency}`
  }
  if (presentation.kind === 'top_categories') {
    return `Based on ${presentation.monthLabel} · ${presentation.currency}`
  }
  if (presentation.kind === 'spend_vs_prior') {
    return `Based on ${presentation.currentLabel} · ${presentation.currency}`
  }
  if (presentation.kind === 'wallet_balances') {
    return `Based on wallet balances · ${presentation.displayCurrency}`
  }
  if (presentation.kind === 'goal_status') {
    return `Based on goal “${presentation.goal.name}” · ${presentation.goal.currency}`
  }
  if (presentation.kind === 'advice') {
    return `Based on total savings + ${presentation.monthLabel} · ${presentation.displayCurrency}`
  }
  return `Based on ${monthLabelFromYm(sessionMonth)}`
}

function ModeToggle({
  mode,
  disabled,
  onChange,
}: {
  mode: Mode
  disabled?: boolean
  onChange: (mode: Mode) => void
}) {
  const advice = mode === 'advice'
  return (
    <div className="group relative shrink-0">
      <button
        type="button"
        role="switch"
        aria-checked={advice}
        aria-label={
          advice
            ? 'Advice mode. Switch to Numbers'
            : 'Numbers mode. Switch to Advice'
        }
        disabled={disabled}
        className="border-input bg-muted relative inline-flex h-10 w-[7.75rem] items-center rounded-full border px-1"
        onClick={() => onChange(advice ? 'numbers' : 'advice')}
      >
        <span
          aria-hidden
          className={`bg-card text-foreground absolute top-1 flex size-8 items-center justify-center rounded-full shadow-sm transition-[left] duration-200 ease-out ${
            advice ? 'left-[calc(100%-2.25rem)]' : 'left-1'
          }`}
        >
          {advice ? <AdviceModeIcon /> : <NumbersModeIcon />}
        </span>
        <span
          className={`text-foreground w-full text-center text-xs font-medium transition-[padding] duration-200 ${
            advice ? 'pr-9' : 'pl-9'
          }`}
        >
          {advice ? 'Advice' : 'Numbers'}
        </span>
      </button>
      <span
        role="tooltip"
        className="bg-foreground text-background pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-56 -translate-x-1/2 px-3 py-2 text-xs font-normal leading-snug group-hover:block group-focus-within:block"
      >
        {advice ? (
          <>
            <span className="font-semibold">Switch to Numbers</span>
            <span className="mt-1 block opacity-90">{NUMBERS_MODE_BLURB}</span>
          </>
        ) : (
          <>
            <span className="font-semibold">Switch to Advice</span>
            <span className="mt-1 block opacity-90">{ADVICE_MODE_BLURB}</span>
          </>
        )}
      </span>
    </div>
  )
}

function FollowUpToggle({
  on,
  disabled,
  onChange,
}: {
  on: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="group relative shrink-0">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={
          on
            ? 'Follow-up on. Include prior Q and A with this ask'
            : 'Follow-up off. Ask as a new question'
        }
        disabled={disabled}
        className="border-input bg-muted relative inline-flex h-10 w-[7.75rem] items-center rounded-full border px-1"
        onClick={() => onChange(!on)}
      >
        <span
          aria-hidden
          className={`bg-card text-foreground absolute top-1 flex size-8 items-center justify-center rounded-full shadow-sm transition-[left] duration-200 ease-out ${
            on ? 'left-[calc(100%-2.25rem)]' : 'left-1'
          }`}
        >
          <span className="text-[10px] font-bold tracking-tight">
            {on ? 'On' : 'Off'}
          </span>
        </span>
        <span
          className={`text-foreground w-full text-center text-xs font-medium transition-[padding] duration-200 ${
            on ? 'pr-9' : 'pl-9'
          }`}
        >
          Follow-up
        </span>
      </button>
      <span
        role="tooltip"
        className="bg-foreground text-background pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-56 -translate-x-1/2 px-3 py-2 text-xs font-normal leading-snug group-hover:block group-focus-within:block"
      >
        <span className="font-semibold">
          {on ? 'Follow-up on' : 'Follow-up off'}
        </span>
        <span className="mt-1 block opacity-90">
          {on
            ? 'Sends prior questions and replies as chatHistory with this ask.'
            : 'Each ask stands alone without prior turns.'}
        </span>
      </span>
    </div>
  )
}

function splitSentences(text: string) {
  const trimmed = text.trim()
  if (trimmed.length === 0) {
    return [] as string[]
  }
  const parts: string[] = []
  let buf = ''
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!
    buf += ch
    if (ch !== '.' && ch !== '!' && ch !== '?') {
      continue
    }
    const prev = trimmed[i - 1]
    const next = trimmed[i + 1]
    if (
      ch === '.' &&
      prev != null &&
      next != null &&
      prev >= '0' &&
      prev <= '9' &&
      next >= '0' &&
      next <= '9'
    ) {
      continue
    }
    parts.push(buf.trim())
    buf = ''
    while (i + 1 < trimmed.length && /\s/.test(trimmed[i + 1]!)) {
      i += 1
    }
  }
  if (buf.trim().length > 0) {
    parts.push(buf.trim())
  }
  return parts.filter((part) => part.length > 0)
}

function parseNumberedItems(text: string) {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length < 2) {
    return null
  }
  const items: string[] = []
  for (const line of lines) {
    const match = line.match(/^\d+[.)]\s+(.+)$/)
    if (match == null || match[1] == null) {
      return null
    }
    items.push(match[1].trim())
  }
  return items.length >= 2 ? items : null
}

function FormattedReply({ reply }: { reply: string }) {
  const numbered = parseNumberedItems(reply)

  if (numbered != null) {
    return (
      <ol className="list-decimal space-y-2 pl-5 text-base leading-relaxed text-foreground">
        {numbered.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    )
  }

  const blocks = reply
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0)

  if (blocks.length <= 1) {
    const sentences = splitSentences(blocks[0] ?? reply)
    const [lead, ...rest] = sentences
    return (
      <div className="space-y-2">
        {lead != null ? (
          <p className="text-base font-semibold leading-relaxed tracking-tight text-foreground">
            {lead}
          </p>
        ) : null}
        {rest.length > 0 ? (
          <p className="text-sm leading-relaxed text-foreground/80">
            {rest.join(' ')}
          </p>
        ) : null}
      </div>
    )
  }

  const [first, ...restBlocks] = blocks
  const sentences = splitSentences(first ?? '')
  const [lead, ...rest] = sentences
  return (
    <div className="space-y-3">
      {lead != null ? (
        <p className="text-base font-semibold leading-relaxed tracking-tight text-foreground">
          {lead}
          {rest.length > 0 ? (
            <span className="font-normal text-foreground/80">
              {' '}
              {rest.join(' ')}
            </span>
          ) : null}
        </p>
      ) : null}
      {restBlocks.map((block) => (
        <p
          key={block.slice(0, 48)}
          className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80"
        >
          {block}
        </p>
      ))}
    </div>
  )
}

function TurnResult({
  turn,
  sessionMonth,
}: {
  turn: AssistantTurn
  sessionMonth: string
}) {
  const hasPresentation = turn.presentation != null
  return (
    <div className="space-y-5">
      <div>
        <p className="text-muted-foreground text-sm leading-snug">
          {turn.question}
        </p>
        {turn.mode === 'advice' &&
        turn.goalName != null &&
        turn.goalName.length > 0 ? (
          <p className="text-muted-foreground mt-1 text-xs">
            Goal · {turn.goalName}
          </p>
        ) : null}
      </div>

      <FormattedReply reply={turn.reply} />

      {hasPresentation ? (
        <AssistantPresentationView presentation={turn.presentation!} />
      ) : null}

      <p className="text-muted-foreground text-xs font-normal">
        {provenanceForTurn(turn, sessionMonth)}
      </p>
    </div>
  )
}

export function Assistant() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState('')
  const [mode, setMode] = useState<Mode>('numbers')
  const [question, setQuestion] = useState('')
  const [goalName, setGoalName] = useState('')
  const [goals, setGoals] = useState<Goal[]>([])
  const [month, setMonth] = useState('')
  const [today, setToday] = useState('')
  const [numbersTurns, setNumbersTurns] = useState<AssistantTurn[]>([])
  const [adviceTurns, setAdviceTurns] = useState<AssistantTurn[]>([])
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [followUp, setFollowUp] = useState(false)

  const modeTurns = mode === 'numbers' ? numbersTurns : adviceTurns

  const activeTurn = useMemo(() => {
    if (activeTurnId == null) {
      return null
    }
    return modeTurns.find((turn) => turn.id === activeTurnId) ?? null
  }, [activeTurnId, modeTurns])

  const historyTurns = useMemo(() => [...modeTurns].reverse(), [modeTurns])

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
        const stored = loadStoredChat(body.username)
        if (stored != null) {
          setMode(stored.mode)
          setGoalName(stored.goalName)
          setNumbersTurns(stored.numbers)
          setAdviceTurns(stored.advice)
          setActiveTurnId(null)
          setHistoryOpen(false)
        }
        setHydrated(true)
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

  useEffect(() => {
    if (!hydrated || username === '') {
      return
    }
    saveStoredChat({
      username,
      mode,
      goalName,
      numbers: numbersTurns.slice(-MAX_TURNS),
      advice: adviceTurns.slice(-MAX_TURNS),
    })
  }, [hydrated, username, mode, goalName, numbersTurns, adviceTurns])

  useEffect(() => {
    if (mode !== 'advice') {
      return
    }
    let cancelled = false
    async function loadGoals() {
      try {
        const response = await apiFetch('/goals/records', {
          credentials: 'include',
        })
        if (!response.ok || cancelled) {
          return
        }
        const items = (await response.json()) as Goal[]
        if (cancelled) {
          return
        }
        setGoals(items)
        setGoalName((current) => {
          if (current !== '' && items.some((item) => item.name === current)) {
            return current
          }
          return items.length === 1 ? items[0]!.name : ''
        })
      } catch {
        /* keep prior goals list */
      }
    }
    void loadGoals()
    return () => {
      cancelled = true
    }
  }, [mode])

  async function signOut() {
    setSubmitting(true)
    try {
      if (username !== '') {
        clearStoredChat(username)
      }
      setNumbersTurns([])
      setAdviceTurns([])
      setActiveTurnId(null)
      setHistoryOpen(false)
      await endSession({ redirect: false })
      router.replace('/')
    } catch {
      setFormError('Could not sign out.')
    } finally {
      setSubmitting(false)
    }
  }

  function clearCurrentModeChat() {
    setFormError('')
    setHistoryOpen(false)
    setActiveTurnId(null)
    setFollowUp(false)
    if (mode === 'numbers') {
      setNumbersTurns([])
    } else {
      setAdviceTurns([])
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setFormError('')
    setHistoryOpen(false)
    setActiveTurnId(null)
    setFollowUp(false)
  }

  async function onAsk(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const asked = question.trim()
    if (asked.length === 0) {
      return
    }
    setFormError('')
    setHistoryOpen(false)
    setSubmitting(true)
    const chatHistory =
      followUp && modeTurns.length > 0
        ? modeTurns.slice(-10).map((turn) => ({
            question: turn.question.slice(0, 200),
            reply: turn.reply.slice(0, 4000),
          }))
        : undefined
    try {
      const payload = {
        question: asked,
        month,
        today,
        mode,
        ...(mode === 'advice' && goalName !== '' ? { goal: goalName } : {}),
        ...(chatHistory != null && chatHistory.length > 0
          ? { chatHistory }
          : {}),
      }
      const response = await apiFetch('/assistant/ask', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = (await response.json().catch(() => null)) as {
        reply?: string
        presentation?: AssistantPresentation
      } | null
      if (body?.reply) {
        if (!response.ok) {
          setFormError(body.reply)
          return
        }
        const turn: AssistantTurn = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          mode,
          question: asked,
          ...(mode === 'advice' && goalName !== '' ? { goalName } : {}),
          reply: body.reply,
          ...(body.presentation != null
            ? { presentation: body.presentation }
            : {}),
          at: new Date().toISOString(),
        }
        if (mode === 'numbers') {
          setNumbersTurns((current) => [...current, turn].slice(-MAX_TURNS))
        } else {
          setAdviceTurns((current) => [...current, turn].slice(-MAX_TURNS))
        }
        setActiveTurnId(turn.id)
        setQuestion('')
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
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-base font-bold tracking-tight">Assistant</h1>
          <div className="flex shrink-0 items-center gap-2">
            {modeTurns.length > 0 ? (
              <Button
                type="button"
                className="h-10"
                disabled={submitting}
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((open) => !open)}
              >
                History
              </Button>
            ) : null}
            {modeTurns.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={submitting}
                onClick={clearCurrentModeChat}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>
        <div className="mt-6 space-y-4">
          <div className="border-border bg-muted/30 border px-4 py-3">
            <p className="text-base font-bold tracking-tight">
              {mode === 'numbers' ? 'Numbers mode' : 'Advice mode'}
            </p>
            <p className="text-muted-foreground mt-1 text-sm leading-snug">
              {mode === 'numbers' ? NUMBERS_MODE_BLURB : ADVICE_MODE_BLURB}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(mode === 'numbers' ? NUMBERS_CHIPS : ADVICE_CHIPS).map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={submitting}
                className="border-border text-foreground hover:bg-muted disabled:opacity-50 border px-3 py-1.5 text-left text-sm"
                onClick={() => setQuestion(chip)}
              >
                {chip}
              </button>
            ))}
          </div>
          <form
            className="border-border bg-card overflow-hidden border"
            onSubmit={onAsk}
          >
            <label htmlFor="assistant-question" className="sr-only">
              Question
            </label>
            <textarea
              id="assistant-question"
              value={question}
              maxLength={200}
              disabled={submitting}
              rows={4}
              placeholder={
                mode === 'numbers'
                  ? 'Ask about spending, income, wallets, or goals…'
                  : 'Ask how to reach your saving goal…'
              }
              className="placeholder:text-muted-foreground text-foreground w-full resize-none border-0 bg-transparent px-4 py-3 text-sm outline-none focus-visible:ring-0"
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
            />
            <div className="flex flex-wrap items-center justify-end gap-2 px-3 py-2">
              <FollowUpToggle
                on={followUp}
                disabled={submitting || modeTurns.length === 0}
                onChange={setFollowUp}
              />
              <ModeToggle
                mode={mode}
                disabled={submitting}
                onChange={switchMode}
              />
              <Button
                type="submit"
                size="icon"
                className="size-10 shrink-0"
                disabled={
                  submitting ||
                  month === '' ||
                  today === '' ||
                  question.trim().length === 0
                }
                aria-label={submitting ? 'Waiting for answer' : 'Ask'}
              >
                {submitting ? <WaitingIcon /> : <AskIcon />}
              </Button>
            </div>
          </form>
          {mode === 'advice' ? (
            <Field label="Goal" htmlFor="assistant-goal">
              <Select
                id="assistant-goal"
                value={goalName}
                onChange={(event) => setGoalName(event.target.value)}
              >
                <option value="">
                  {goals.length === 0 ? 'No goals yet' : 'Select a goal'}
                </option>
                {goals.map((goal) => (
                  <option key={goal.goalId} value={goal.name}>
                    {goal.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <FormError message={formError} className="mt-2" />
          {historyOpen && historyTurns.length > 0 ? (
            <div className="border-border border p-4">
              <p className="text-base font-bold tracking-tight">
                Questions this session
              </p>
              <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto">
                {historyTurns.map((turn) => {
                  const selected = turn.id === activeTurn?.id
                  return (
                    <li key={turn.id}>
                      <button
                        type="button"
                        className={`w-full px-3 py-2.5 text-left text-sm ${
                          selected
                            ? 'bg-foreground text-background'
                            : 'hover:bg-muted text-foreground'
                        }`}
                        onClick={() => {
                          setActiveTurnId(turn.id)
                          setHistoryOpen(false)
                        }}
                      >
                        <span className="line-clamp-2">{turn.question}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}
          {activeTurn != null && !historyOpen ? (
            <div className="border-border border p-4">
              <TurnResult turn={activeTurn} sessionMonth={month} />
            </div>
          ) : null}
        </div>
      </section>
    </main>
  )
}
