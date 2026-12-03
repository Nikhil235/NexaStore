'use client'

import { useState } from 'react'
import { toast } from 'sonner'

export function ContactForm() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    orderNumber: '',
    message: '',
    website: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to send message.')
        return
      }
      setConfirmationMsg(
        String(json.data?.message || 'Thank you for reaching out. Our support team will respond within 1 business day.'),
      )
      toast.success(json.data.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmationMsg) {
    return (
      <div className="rounded-2xl border border-sage/30 bg-sage/10 p-6 text-sm text-sage">
        {confirmationMsg}
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={form.website}
        onChange={(e) => setForm({ ...form, website: e.target.value })}
        className="hidden"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <input
          required
          placeholder="Your Name *"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-xs"
        />
        <input
          required
          type="email"
          placeholder="Email Address *"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-xs"
        />
        <input
          placeholder="Phone (+91)"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          className="rounded-xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-xs"
        />
        <input
          placeholder="Order Number (Optional)"
          value={form.orderNumber}
          onChange={(e) => setForm({ ...form, orderNumber: e.target.value.toUpperCase() })}
          className="rounded-xl border border-hairline bg-canvas px-4 py-2.5 font-mono text-xs uppercase"
        />
      </div>
      <input
        required
        placeholder="Subject *"
        value={form.subject}
        onChange={(e) => setForm({ ...form, subject: e.target.value })}
        className="w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-xs"
      />
      <textarea
        required
        minLength={10}
        rows={5}
        placeholder="How can our support team help? *"
        value={form.message}
        onChange={(e) => setForm({ ...form, message: e.target.value })}
        className="w-full rounded-xl border border-hairline bg-canvas p-4 text-xs"
      />
      <button
        type="submit"
        disabled={submitting}
        className="rounded-full bg-ink px-6 py-3 text-xs font-medium text-canvas"
      >
        {submitting ? 'Sending…' : 'Send Message'}
      </button>
    </form>
  )
}
