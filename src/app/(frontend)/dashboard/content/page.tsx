import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { ContentClient } from '@/components/dashboard/content/content-client'

export const dynamic = 'force-dynamic'

export default async function DashboardContentPage() {
  const { user, allowed } = await checkDashboardPermission(
    'content:manage',
    '/dashboard/content',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="content:manage"
        moduleName="Content & Media"
      />
    )
  }

  return <ContentClient />
}
