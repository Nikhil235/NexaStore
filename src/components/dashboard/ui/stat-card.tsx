import React from 'react'

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string
  value: string | number
  hint?: string
  icon?: React.ReactNode
  tone?: 'default' | 'accent' | 'warning' | 'success'
}) {
  const toneClasses: Record<typeof tone, string> = {
    default: 'border-hairline bg-surface',
    accent: 'border-bronze/30 bg-surface',
    warning: 'border-amber-500/30 bg-amber-500/5',
    success: 'border-sage/30 bg-sage/5',
  }

  return (
    <div className={`rounded-2xl border p-5 transition-colors ${toneClasses[tone]}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
          {label}
        </span>
        {icon && (
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-hairline bg-stone-soft text-muted">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-3 font-display text-3xl tracking-tight text-ink tabular-nums">
        {value}
      </div>
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </div>
  )
}
