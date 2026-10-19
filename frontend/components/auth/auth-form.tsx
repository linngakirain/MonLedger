'use client'

import { useEffect, useState, type SubmitEvent } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { FormError } from '@/components/ui/form-error'
import { Input } from '@/components/ui/input'
import { apiUrl } from '@/lib/api'

type Mode = 'login' | 'signup'

const USERNAME_MAX = 16
const PASSWORD_MIN = 8
const PASSWORD_MAX = 256

type FieldErrors = {
  username?: string
  password?: string
  confirmPassword?: string
}

function validate(
  mode: Mode,
  fields: {
    username: string
    password: string
    confirmPassword: string
  },
): FieldErrors {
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
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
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
      if (mode === 'signup') {
        const response = await fetch(apiUrl('/auth/signup'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            username: username.trim(),
            password,
          }),
        })
        if (response.status === 409) {
          setFormError('That username is already taken.')
          return
        }
        if (!response.ok) {
          setFormError('Something went wrong. Try again.')
          return
        }
      }

      const result = await signIn('credentials', {
        username: username.trim(),
        password,
        redirect: false,
      })
      if (result?.ok) {
        router.replace('/home')
        return
      }
      setFormError(
        mode === 'login'
          ? 'That username or password is incorrect.'
          : 'Something went wrong. Try again.',
      )
    } catch {
      setFormError('The server could not be reached.')
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    fetch(apiUrl('/auth/session'), { credentials: 'include' })
      .then((response) => {
        if (response.ok && !cancelled) {
          router.replace('/home')
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [router])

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
            Record what you spend, see the pattern, and check whether a savings
            goal is still realistic.
          </p>
        </div>
        <p className="text-background/60 mt-4 hidden text-sm lg:mt-0 lg:block">
          For YOU starting to manage money on your own.
        </p>
      </section>

      <section className="flex flex-1 items-start justify-center px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:items-center sm:px-10 sm:py-12">
        <div className="w-full max-w-sm">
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
            <Field label="Username" htmlFor="username" error={errors.username}>
              <Input
                id="username"
                name="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                maxLength={USERNAME_MAX}
                value={username}
                aria-invalid={errors.username != null}
                aria-describedby={
                  errors.username ? 'username-error' : undefined
                }
                onChange={(event) => setUsername(event.target.value)}
              />
            </Field>

            <Field
              label="Password"
              htmlFor="password"
              error={errors.password}
              action={
                <button
                  type="button"
                  className="text-muted-foreground -mr-2 inline-flex min-h-11 items-center px-2 text-base lg:min-h-0 lg:text-sm"
                  onClick={() => setShowPassword((current) => !current)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              }
            >
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                maxLength={PASSWORD_MAX}
                value={password}
                aria-invalid={errors.password != null}
                aria-describedby={
                  errors.password ? 'password-error' : undefined
                }
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>

            {mode === 'signup' ? (
              <Field
                label="Confirm password"
                htmlFor="confirm-password"
                error={errors.confirmPassword}
              >
                <Input
                  id="confirm-password"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX}
                  value={confirmPassword}
                  aria-invalid={errors.confirmPassword != null}
                  aria-describedby={
                    errors.confirmPassword
                      ? 'confirm-password-error'
                      : undefined
                  }
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </Field>
            ) : null}

            <FormError message={formError} />

            <Button
              className="mt-2 h-12 w-full text-base lg:h-9 lg:text-sm"
              type="submit"
              disabled={submitting}
            >
              {submitting
                ? 'Please wait'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </Button>
          </form>

          <p className="text-muted-foreground mt-6 text-base lg:text-sm">
            {mode === 'login'
              ? 'New to MonLedger?'
              : 'Already have an account?'}{' '}
            <button
              type="button"
              className="text-foreground inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline lg:min-h-0"
              onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </div>
      </section>
    </main>
  )
}
