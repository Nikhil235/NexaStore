'use client'

import { useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { toast } from 'sonner'

export function NewsletterForm() {
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setSubmitting(true)
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'homepage', website }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Please enter a valid email address.')
        return
      }
      const msg = String(json.data?.message || 'You are subscribed to studio dispatches.')
      setSuccessMessage(msg)
      setEmail('')
      toast.success(msg)
    } catch {
      toast.error('Could not subscribe right now.')
    } finally {
      setSubmitting(false)
    }
  }

  if (successMessage) {
    return (
      <div className="inline-flex items-center gap-2 rounded-full border border-sage/30 bg-sage/10 px-5 py-3 text-sm font-medium text-sage">
        <Check className="h-4 w-4" />
        {successMessage}
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto flex w-full max-w-md flex-col gap-3 sm:flex-row">
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
      />
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="your.name@studio.in"
        aria-label="Email address for newsletter"
        className="h-12 flex-1 rounded-full border border-hairline bg-surface px-5 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
      />
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-medium text-canvas transition hover:opacity-90 disabled:opacity-60"
      >
        {submitting ? 'Joining…' : 'Join Dispatch'}
        <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  )
}
