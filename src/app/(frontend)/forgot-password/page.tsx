'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'

function ForgotPasswordForm() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const token = searchParams.get('token')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [mismatchError, setMismatchError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [sentMessage, setSentMessage] = useState('')

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const json = await res.json()
      if (json.success) {
        setSentMessage(json.data.message)
        toast.success('Reset instructions sent')
      } else {
        toast.error(json?.error?.message || 'Unable to process request.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirmPassword) {
      const msg = 'Passwords do not match.'
      setMismatchError(msg)
      toast.error(msg)
      return
    }
    setMismatchError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })
      const json = await res.json()
      if (json.success) {
        toast.success(json.data.message)
        router.push('/login')
      } else {
        toast.error(json?.error?.message || 'Reset failed.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-16">
      <div className="rounded-2xl border border-hairline bg-surface p-5 sm:rounded-3xl sm:p-8">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">
          {token ? 'Set New Password' : 'Reset Password'}
        </h1>
        {token ? (
          <form onSubmit={handleReset} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-ink">
                New Password (min 8 chars)
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (mismatchError) setMismatchError('')
                  }}
                  className="w-full rounded-xl border border-hairline bg-canvas py-2.5 pr-10 pl-4 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink">Confirm New Password</label>
              <div className="relative mt-1.5">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    if (mismatchError) setMismatchError('')
                  }}
                  className="w-full rounded-xl border border-hairline bg-canvas py-2.5 pr-10 pl-4 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={
                    showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                  }
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {mismatchError && (
                <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                  {mismatchError}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-ink py-3 text-xs font-medium text-canvas disabled:opacity-50"
            >
              {submitting ? 'Updating…' : 'Update Password'}
            </button>
          </form>
        ) : (
          <>
            <p className="mt-2 text-xs text-muted">
              Enter your account email and we will dispatch a secure password reset link.
            </p>
            {sentMessage ? (
              <div className="mt-6 rounded-2xl border border-sage/30 bg-sage/10 p-4 text-xs text-sage">
                {sentMessage}
              </div>
            ) : (
              <form onSubmit={handleForgot} className="mt-6 space-y-4">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your.email@example.in"
                  className="w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-full bg-ink py-3 text-xs font-medium text-canvas"
                >
                  {submitting ? 'Sending…' : 'Send Reset Link'}
                </button>
              </form>
            )}
          </>
        )}
        <p className="mt-6 text-center text-xs text-muted">
          <Link href="/login" className="underline hover:text-ink">
            Return to Sign In
          </Link>
        </p>
      </div>
    </section>
  )
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-16 text-xs text-muted">Loading…</div>}>
      <ForgotPasswordForm />
    </Suspense>
  )
}
