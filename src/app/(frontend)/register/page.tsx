'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useStorefront, type PublicUser } from '@/components/providers/storefront-provider'

export default function RegisterPage() {
  const router = useRouter()
  const { setAuthenticatedUser, refreshAuth, refreshCart } = useStorefront()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, password }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        const firstDetail = json?.error?.details
          ? Object.values(json.error.details as Record<string, string[]>)[0]?.[0]
          : null
        const msg = firstDetail || json?.error?.message || 'Registration failed.'
        setErrorMessage(msg)
        toast.error(msg)
        return
      }
      const createdUser = (json?.data?.user as PublicUser | undefined) ?? null
      if (createdUser) {
        setAuthenticatedUser(createdUser)
      } else {
        await refreshAuth()
      }
      void refreshCart()
      toast.success('Account created! Check your inbox to verify your email.')
      router.push('/')
      router.refresh()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-16">
      <div className="rounded-2xl border border-hairline bg-surface p-5 sm:rounded-3xl sm:p-8">
        <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">Create Account</p>
        <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">Join NexaStore</h1>
        <p className="mt-1.5 text-xs text-muted">
          Save Indian delivery addresses, manage wishlists, and download GST invoices anytime.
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
            <label htmlFor="register-name" className="block text-xs font-medium text-ink">
              Full Name *
            </label>
            <input
              id="register-name"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                if (errorMessage) setErrorMessage('')
              }}
              className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="register-email" className="block text-xs font-medium text-ink">
              Email Address *
            </label>
            <input
              id="register-email"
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
            <label htmlFor="register-phone" className="block text-xs font-medium text-ink">
              Indian Mobile (Optional)
            </label>
            <input
              id="register-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="register-password" className="block text-xs font-medium text-ink">
              Password (min 8 chars) *
            </label>
            <div className="relative mt-1.5">
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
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
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3 text-xs font-medium text-canvas transition hover:opacity-90 disabled:opacity-75"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Creating account…
              </>
            ) : (
              <>
                Create Account
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-muted">
          Already registered?{' '}
          <Link href="/login" className="font-medium text-ink underline">
            Sign in
          </Link>
        </p>
      </div>
    </section>
  )
}
