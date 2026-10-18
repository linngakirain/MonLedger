'use client'

import { useState, type SubmitEvent } from 'react'
import { Button } from '@/components/ui/button'

type Mode = 'login' | 'signup'

const USERNAME_MAX = 16
const PASSWORD_MIN = 8
const PASSWORD_MAX = 256

const fieldClass =
  'border-input bg-background h-12 w-full rounded-lg border px-3.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 lg:h-10 lg:rounded-md lg:px-3 lg:text-sm'

type FieldErrors = {
  username?: string
  password?: string
  confirmPassword?: string
}

function apiUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? ''
  return `${base}${path}`
}

function validate(mode: Mode, fields: {
  username: string
  password: string
  confirmPassword: string
}): FieldErrors {
  const errors: FieldErrors = {}
  const username = fields.username.trim()

  if (username.length < 1) {
    errors.username = 'Enter a username.'
  } else if (username.length > USERNAME_MAX) {
    errors.username = `Use at most ${USERNAME_MAX} characters.`
  }

  if (fields.password.length < PASSWORD_MIN) {
    errors.password = `Use at least ${PASSWORD_MIN} characters.`
  } else if (fields.password.length > PASSWORD_MAX) {
    errors.password = `Use at most ${PASSWORD_MAX} characters.`
  }

  if (mode === 'signup' && fields.password !== fields.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.'
  }

  return errors
}

export function AuthForm() {
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [signedInAs, setSignedInAs] = useState<string | null>(null)

  function switchMode(next: Mode) {
    setMode(next)
    setErrors({})
    setFormError('')
    setConfirmPassword('')
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validate(mode, { username, password, confirmPassword })
    setErrors(nextErrors)
    setFormError('')
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch(apiUrl(mode === 'login' ? '/auth/login' : '/auth/signup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      })

      if (response.ok) {
        setSignedInAs(username.trim())
        setPassword('')
        setConfirmPassword('')
        return
      }

      if (response.status === 403) {
        setFormError('That username or password is incorrect.')
        return
      }

      if (response.status === 409) {
        setFormError('That username is already taken.')
        return
      }

      setFormError('Something went wrong. Try again.')
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  async function signOut() {
    setSubmitting(true)
    setFormError('')
    try {
      const response = await fetch(apiUrl('/auth/logout'), {
        method: 'POST',
        credentials: 'include',
      })
      if (!response.ok) {
        setFormError('Could not sign out.')
        return
      }
      setSignedInAs(null)
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-dvh flex-1 flex-col lg:grid lg:min-h-full lg:grid-cols-2">
      <section className="bg-foreground text-background px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 lg:flex lg:flex-col lg:justify-between lg:gap-10 lg:px-14 lg:py-16">
        <p className="text-xs font-medium tracking-[0.18em] uppercase lg:text-sm">
          MonLedger
        </p>
        <div className="mt-3 max-w-md space-y-2 lg:mt-0 lg:space-y-4">
          <h1 className="text-xl font-semibold tracking-tight text-balance lg:text-4xl">
            Spending, savings, and goals in one place.
          </h1>
          <p className="text-background/75 hidden text-sm leading-6 sm:block lg:text-base">
            Record what you spend, see the pattern, and check whether a
            savings goal is still realistic.
          </p>
        </div>
        <p className="text-background/60 mt-4 hidden text-sm lg:mt-0 lg:block">
          For YOU starting to manage money on your own.
        </p>
      </section>

      <section className="flex flex-1 items-start justify-center px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:items-center sm:px-10 sm:py-12">
        <div className="w-full max-w-sm">
          {signedInAs == null ? (
            <>
              <div className="mb-6 space-y-2 lg:mb-8">
                <h2 className="text-2xl font-semibold tracking-tight">
                  {mode === 'login' ? 'Sign in' : 'Create an account'}
                </h2>
                {mode === 'signup' ? (
                  <p className="text-muted-foreground text-sm leading-6">
                    Choose a username and a password of at least 8 characters.
                  </p>
                ) : null}
              </div>

              <form className="space-y-4" onSubmit={onSubmit} noValidate>
                <div className="space-y-2">
                  <label className="text-sm font-medium" htmlFor="username">
                    Username
                  </label>
                  <input
                    id="username"
                    name="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="username"
                    maxLength={USERNAME_MAX}
                    value={username}
                    aria-invalid={errors.username != null}
                    aria-describedby={errors.username ? 'username-error' : undefined}
                    onChange={(event) => setUsername(event.target.value)}
                    className={fieldClass}
                  />
                  {errors.username ? (
                    <p id="username-error" className="text-destructive text-sm">
                      {errors.username}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium" htmlFor="password">
                      Password
                    </label>
                    <button
                      type="button"
                      className="text-muted-foreground -mr-2 inline-flex min-h-11 items-center px-2 text-base lg:min-h-0 lg:text-sm"
                      onClick={() => setShowPassword((current) => !current)}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    maxLength={PASSWORD_MAX}
                    value={password}
                    aria-invalid={errors.password != null}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    onChange={(event) => setPassword(event.target.value)}
                    className={fieldClass}
                  />
                  {errors.password ? (
                    <p id="password-error" className="text-destructive text-sm">
                      {errors.password}
                    </p>
                  ) : null}
                </div>

                {mode === 'signup' ? (
                  <div className="space-y-2">
                    <label className="text-sm font-medium" htmlFor="confirm-password">
                      Confirm password
                    </label>
                    <input
                      id="confirm-password"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      maxLength={PASSWORD_MAX}
                      value={confirmPassword}
                      aria-invalid={errors.confirmPassword != null}
                      aria-describedby={
                        errors.confirmPassword ? 'confirm-password-error' : undefined
                      }
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      className={fieldClass}
                    />
                    {errors.confirmPassword ? (
                      <p id="confirm-password-error" className="text-destructive text-sm">
                        {errors.confirmPassword}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {formError ? (
                  <p role="alert" className="text-destructive text-sm">
                    {formError}
                  </p>
                ) : null}

                <Button className="mt-2 h-12 w-full text-base lg:h-9 lg:text-sm" type="submit" disabled={submitting}>
                  {submitting
                    ? 'Please wait'
                    : mode === 'login'
                      ? 'Sign in'
                      : 'Create account'}
                </Button>
              </form>

              <p className="text-muted-foreground mt-6 text-base lg:text-sm">
                {mode === 'login' ? 'New to MonLedger?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  className="text-foreground inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline lg:min-h-0"
                  onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                >
                  {mode === 'login' ? 'Create an account' : 'Sign in'}
                </button>
              </p>
            </>
          ) : (
            <div className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-2xl font-semibold tracking-tight">Signed in</h2>
                <p className="text-muted-foreground text-sm leading-6">
                  You are signed in as {signedInAs}.
                </p>
              </div>
              {formError ? (
                <p role="alert" className="text-destructive text-sm">
                  {formError}
                </p>
              ) : null}
              <Button
                className="h-12 text-base lg:h-9 lg:text-sm"
                variant="outline"
                type="button"
                disabled={submitting}
                onClick={signOut}
              >
                {submitting ? 'Please wait' : 'Sign out'}
              </Button>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
