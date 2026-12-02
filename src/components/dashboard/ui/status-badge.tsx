const BADGE_VARIANTS: Record<string, string> = {
  // Order statuses
  pending_payment: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  payment_failed: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  confirmed: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  processing: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  shipped: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  delivered: 'border-sage/30 bg-sage/10 text-sage',
  cancelled: 'border-stone-400/30 bg-stone-soft text-muted',
  return_requested: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  refunded: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',

  // Payment statuses
  paid: 'border-sage/30 bg-sage/10 text-sage',
  authorized: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  cod_pending: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  cod_collected: 'border-sage/30 bg-sage/10 text-sage',
  failed: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  partially_refunded: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',

  // Catalog / generic / moderation / user statuses
  active: 'border-sage/30 bg-sage/10 text-sage',
  published: 'border-sage/30 bg-sage/10 text-sage',
  approved: 'border-sage/30 bg-sage/10 text-sage',
  processed: 'border-sage/30 bg-sage/10 text-sage',
  draft: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  pending: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  received: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  ignored: 'border-hairline bg-stone-soft text-muted',
  archived: 'border-hairline bg-stone-soft text-muted',
  inactive: 'border-hairline bg-stone-soft text-muted',
  blocked: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  rejected: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',

  // Roles
  super_admin: 'border-bronze/40 bg-bronze/15 text-bronze',
  admin: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  inventory_manager: 'border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300',
  support_agent: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  customer: 'border-hairline bg-stone-soft text-muted',
}

export function formatStatusLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function StatusBadge({
  value,
  label,
  className,
}: {
  value: string
  label?: string
  className?: string
}) {
  const key = value.toLowerCase()
  const style = BADGE_VARIANTS[key] ?? 'border-hairline bg-stone-soft text-muted'

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-wide uppercase whitespace-nowrap ${style} ${className ?? ''}`}
    >
      {label ?? formatStatusLabel(value)}
    </span>
  )
}
