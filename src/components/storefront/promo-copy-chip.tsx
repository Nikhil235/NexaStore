'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'

export function PromoCopyChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(code)
        setCopied(true)
        toast.success(`Copied code ${code}`)
        setTimeout(() => setCopied(false), 2000)
      }}
      className="inline-flex items-center gap-2 rounded-full border border-hairline bg-canvas/90 px-4 py-2 font-mono text-xs font-semibold tracking-wider text-ink transition hover:border-ink"
    >
      <span>CODE: {code}</span>
      {copied ? <Check className="h-3.5 w-3.5 text-sage" /> : <Copy className="h-3.5 w-3.5 text-muted" />}
    </button>
  )
}
