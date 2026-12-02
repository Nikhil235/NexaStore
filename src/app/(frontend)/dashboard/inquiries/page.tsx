import { hasPermission } from '@/lib/commerce/rbac'
import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { InquiriesClient } from '@/components/dashboard/inquiries/inquiries-client'

export const dynamic = 'force-dynamic'

export default async function DashboardInquiriesPage() {
  const { user, allowed } = await checkDashboardPermission(
    'customers:read',
    '/dashboard/inquiries',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="customers:read"
        moduleName="Inquiries & Leads"
      />
    )
  }

  const canUpdate =
    hasPermission(user.role, 'reviews:moderate') ||
    hasPermission(user.role, 'customers:manage')

  return <InquiriesClient canUpdate={canUpdate} />
}
