import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { SettingsClient } from '@/components/dashboard/settings/settings-client'

export const dynamic = 'force-dynamic'

export default async function DashboardSettingsPage() {
  const { user, allowed } = await checkDashboardPermission(
    'settings:manage',
    '/dashboard/settings',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="settings:manage"
        moduleName="Store Settings"
      />
    )
  }

  return <SettingsClient />
}
