'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, MailCheck, XCircle } from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'

function VerifyEmailContent() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token') || ''
  const { refreshAuth } = useStorefront()

  const [state, setState] = useState<'loading' | 'verified' | 'error'>(
    token ? 'loading' : 'error',
  )
  const [message, setMessage] = useState(
    token ? 'Verifying your email address…' : 'Missing or invalid verification token.',
  )
  const [verifiedEmail, setVerifiedEmail] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    const run = async () => {
      try {
        const res = await fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
          cache: 'no-store',
        })
        const json = await res.json()
        if (!active) return
        if (!res.ok || !json.success) {
          setState('error')
          setMessage(json?.error?.message || 'Verification link is invalid or has expired.')
          return
        }
        setState('verified')
        setVerifiedEmail(String(json.data?.email || ''))
        setMessage('Your email address has been verified.')
        await refreshAuth()
      } catch {
        if (!active) return
        setState('error')
        setMessage('Unable to verify your email right now. Please try again.')
      }
    }
    void run()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  return (
    <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="rounded-3xl border border-hairline bg-surface p-8 text-center">
        {state === 'loading' && (
          <>
            <MailCheck className="mx-auto h-10 w-10 text-bronze" />
            <h1 className="mt-4 font-display text-3xl text-ink">Verifying Email</h1>
            <p className="mt-2 text-xs text-muted">{message}</p>
          </>
        )}

        {state === 'verified' && (
          <>
            <CheckCircle2 className="mx-auto h-10 w-10 text-sage" />
            <h1 className="mt-4 font-display text-3xl text-ink">Email Verified</h1>
            <p className="mt-2 text-xs text-muted">
              {verifiedEmail ? (
                <>
                  <span className="font-mono text-ink">{verifiedEmail}</span> is now verified on your
                  NexaStore account.
                </>
              ) : (
                message
              )}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/account"
                className="rounded-full bg-ink px-6 py-2.5 text-xs font-medium text-canvas"
              >
                Go to Account
              </Link>
              <Link
                href="/products"
                className="rounded-full border border-hairline px-6 py-2.5 text-xs font-medium text-ink hover:border-ink"
              >
                Browse Catalog
              </Link>
            </div>
          </>
        )}

        {state === 'error' && (
          <>
            <XCircle className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
            <h1 className="mt-4 font-display text-3xl text-ink">Verification Unavailable</h1>
            <p className="mt-2 text-xs text-muted">{message}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/account"
                className="rounded-full bg-ink px-6 py-2.5 text-xs font-medium text-canvas"
              >
                Request Fresh Link
              </Link>
              <Link
                href="/login"
                className="rounded-full border border-hairline px-6 py-2.5 text-xs font-medium text-ink hover:border-ink"
              >
                Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <section className="mx-auto max-w-md px-4 py-16 text-center text-xs text-muted">
          Verifying email…
        </section>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  )
}
