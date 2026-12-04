'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useStorefront, type PublicUser } from '@/components/providers/storefront-provider'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get('redirect') || ''
  const { setAuthenticatedUser, refreshAuth, refreshCart } = useStorefront()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [totpRequired, setTotpRequired] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          ...(totpRequired && totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        const code = json?.error?.code
        if (code === 'TOTP_REQUIRED' || code === 'INVALID_TOTP') {
          setTotpRequired(true)
        }
        const msg = json?.error?.message || 'Invalid credentials.'
        setErrorMessage(msg)
        toast.error(msg)
        return
      }
      let signedUser = (json?.data?.user as PublicUser | undefined) ?? null
      if (signedUser) {
        setAuthenticatedUser(signedUser)
      } else {
        signedUser = await refreshAuth()
      }
      void refreshCart()
      toast.success(`Welcome back, ${signedUser?.name || 'friend'}`)
      if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) {
        router.push(redirectTo)
      } else if (signedUser && signedUser.role !== 'customer') {
        router.push('/dashboard')
      } else {
        router.push('/')
      }
      router.refresh()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-16">
      <div className="rounded-2xl border border-hairline bg-surface p-5 sm:rounded-3xl sm:p-8">
        <p className="font-mono text-[11px] tracking-[0.12em] text-bronze uppercase">Account</p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">Sign In</h1>
        <p className="mt-1.5 text-xs text-muted">
          Access your orders, GST tax invoices, wishlist, and saved Indian addresses.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {errorMessage}
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-ink">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (errorMessage) setErrorMessage('')
              }}
              className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-xs font-medium text-ink">
                Password
              </label>
              <Link href="/forgot-password" className="text-[11px] text-bronze hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  if (errorMessage) setErrorMessage('')
                }}
                className="w-full rounded-xl border border-hairline bg-canvas py-2.5 pr-10 pl-4 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {totpRequired && (
            <div>
              <label htmlFor="login-totp" className="block text-xs font-medium text-ink">
                6-Digit Authenticator Code
              </label>
              <input
                id="login-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="123456"
                value={totpCode}
                onChange={(e) => {
                  setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  if (errorMessage) setErrorMessage('')
                }}
                className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-base tracking-[0.3em] text-ink focus:border-ink focus:outline-none sm:text-sm"
              />
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3 text-xs font-medium text-canvas transition hover:opacity-90 disabled:opacity-75"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Verifying credentials…
              </>
            ) : (
              <>
                Sign In
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-muted">
          New to NexaStore?{' '}
          <Link href="/register" className="font-medium text-ink underline">
            Create an account
          </Link>
        </p>

        <div className="mt-7 border-t border-hairline pt-5">
          {process.env.NODE_ENV !== 'production' && (
            <p className="mb-2 text-[11px] text-muted">
              Local development: use the seeded customer or staff credentials configured in{' '}
              <code className="font-mono text-ink">.env.local</code>.
            </p>
          )}
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sage" />
            Protected with encrypted sessions. Your saved addresses and GST invoices stay private.
          </p>
        </div>
      </div>
    </section>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-16 text-xs text-muted">Loading…</div>}>
      <LoginForm />
    </Suspense>
  )
}
