import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { AuditLogsClient } from '@/components/dashboard/audit-logs/audit-logs-client'

export const dynamic = 'force-dynamic'

export default async function DashboardAuditLogsPage() {
  const { user, allowed } = await checkDashboardPermission(
    'audit:read',
    '/dashboard/audit-logs',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="audit:read"
        moduleName="Audit Logs & Webhooks"
      />
    )
  }

  return <AuditLogsClient />
}
