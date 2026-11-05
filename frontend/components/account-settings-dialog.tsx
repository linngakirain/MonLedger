'use client'

import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import type { AiSettingsGet, GenaiModel } from '@monledger/shared/schema/index'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'

const MODELS: GenaiModel[] = [
  'DeepSeek-V3.2',
  'DeepSeek-V4-Flash',
  'DeepSeek-V4-Pro',
]

export function AccountSettingsDialog({
  open,
  username,
  onClose,
}: {
  open: boolean
  username: string
  onClose: () => void
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [configured, setConfigured] = useState(false)
  const [keyPreview, setKeyPreview] = useState<string | null>(null)
  const [model, setModel] = useState<GenaiModel>('DeepSeek-V4-Flash')
  const [apiKey, setApiKey] = useState('')

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      setMessage('')
      setApiKey('')
      try {
        const response = await apiFetch('/auth/ai-settings', {
          credentials: 'include',
        })
        if (!response.ok) {
          if (!cancelled) {
            setError('Could not load account settings.')
          }
          return
        }
        const body = (await response.json()) as AiSettingsGet
        if (cancelled) {
          return
        }
        setConfigured(body.configured)
        setKeyPreview(body.keyPreview)
        setModel(body.model)
      } catch {
        if (!cancelled) {
          setError('The server could not be reached.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }
      if (panelRef.current?.contains(target)) {
        return
      }
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, onClose])

  async function onSave(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const body: { model: GenaiModel; apiKey?: string } = { model }
      if (apiKey.trim().length > 0) {
        body.apiKey = apiKey.trim()
      }
      const response = await apiFetch('/auth/ai-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        setError('Could not save account settings.')
        return
      }
      const saved = (await response.json()) as AiSettingsGet
      setConfigured(saved.configured)
      setKeyPreview(saved.keyPreview)
      setModel(saved.model)
      setApiKey('')
      setMessage(
        saved.configured
          ? 'Account AI settings saved.'
          : 'Model saved. Add an API key to enable AI features.',
      )
    } catch {
      setError('The server could not be reached.')
    } finally {
      setSaving(false)
    }
  }

  async function onClearKey() {
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const response = await apiFetch('/auth/ai-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ model, apiKey: null }),
      })
      if (!response.ok) {
        setError('Could not clear the API key.')
        return
      }
      const saved = (await response.json()) as AiSettingsGet
      setConfigured(saved.configured)
      setKeyPreview(saved.keyPreview)
      setModel(saved.model)
      setApiKey('')
      setMessage('API key cleared.')
    } catch {
      setError('The server could not be reached.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return null
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-settings-title"
      className="bg-card text-card-foreground absolute top-full right-0 z-50 mt-2 flex max-h-[min(32rem,calc(100dvh-5rem))] w-[min(24rem,calc(100vw-2.5rem))] flex-col overflow-hidden border shadow-md"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2
            id="account-settings-title"
            className="text-base font-semibold tracking-tight"
          >
            User account settings
          </h2>
          <p className="text-muted-foreground mt-0.5 text-sm">
            Signed in as <span className="text-foreground">{username}</span>.
            API keys and AI model for this account.
          </p>
        </div>
        <button
          type="button"
          className="text-muted-foreground hover:bg-muted inline-flex min-h-11 min-w-11 items-center justify-center text-sm"
          aria-label="Close"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {loading ? (
          <p className="text-muted-foreground text-sm">Loading</p>
        ) : (
          <form className="space-y-3" onSubmit={onSave}>
            <p className="text-muted-foreground text-sm">
              Use your HKU Developer Portal subscription key with DeepSeek via
              Chat Completions. Limits from HKU: 3/min, 300/day, 900/month.
            </p>
            <Field label="Model" htmlFor="account-ai-model">
              <Select
                id="account-ai-model"
                value={model}
                onChange={(event) =>
                  setModel(event.target.value as GenaiModel)
                }
              >
                {MODELS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="API key"
              htmlFor="account-ai-key"
              action={
                configured && keyPreview != null ? (
                  <span className="text-muted-foreground text-xs">
                    Saved {keyPreview}
                  </span>
                ) : null
              }
            >
              <Input
                id="account-ai-key"
                type="password"
                autoComplete="off"
                placeholder={
                  configured
                    ? 'Leave blank to keep the saved key'
                    : 'HKU subscription key'
                }
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
              />
            </Field>
            <FormError message={error} />
            {message.length > 0 ? (
              <p className="text-muted-foreground text-sm">{message}</p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-12 text-base sm:h-9 sm:text-sm"
                disabled={saving || !configured}
                onClick={() => void onClearKey()}
              >
                Clear API key
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 text-base sm:h-9 sm:text-sm"
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="h-12 text-base sm:h-9 sm:text-sm"
                disabled={saving}
              >
                Save
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
