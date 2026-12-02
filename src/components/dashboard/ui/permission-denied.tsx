import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { getRoleLabel, type AdminPermission } from '@/lib/commerce/rbac'
import type { AppRole } from '@/access/roles'

export function PermissionDenied({
  role,
  requiredPermission,
  moduleName,
}: {
  role: AppRole
  requiredPermission: AdminPermission
  moduleName: string
}) {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-2xl border border-hairline bg-surface p-8 text-center">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <p className="mt-4 font-mono text-[10px] tracking-[0.2em] text-muted uppercase">
        403 · Access Restricted
      </p>
      <h2 className="mt-1 font-display text-3xl text-ink">{moduleName}</h2>
      <p className="mt-2 text-sm text-muted">
        Your current role (<strong className="text-ink">{getRoleLabel(role)}</strong>) does not
        include the <code className="rounded bg-stone-soft px-1.5 py-0.5 text-xs">{requiredPermission}</code> permission.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link
          href="/dashboard"
          className="inline-flex h-9 items-center justify-center rounded-xl bg-ink px-4 text-xs font-medium text-canvas hover:opacity-90"
        >
          Back to Overview
        </Link>
      </div>
    </div>
  )
}
