import { hasPermission } from '@/lib/commerce/rbac'
import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { CustomersClient } from '@/components/dashboard/customers/customers-client'

export const dynamic = 'force-dynamic'

export default async function DashboardCustomersPage() {
  const { user, allowed } = await checkDashboardPermission(
    'customers:read',
    '/dashboard/customers',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="customers:read"
        moduleName="Customers & Roles"
      />
    )
  }

  return (
    <CustomersClient
      currentUserId={String(user.id)}
      canManage={hasPermission(user.role, 'customers:manage')}
      canAssignRoles={hasPermission(user.role, 'roles:assign')}
    />
  )
}
