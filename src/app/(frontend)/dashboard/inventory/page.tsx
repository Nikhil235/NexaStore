import { hasPermission } from '@/lib/commerce/rbac'
import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { InventoryClient } from '@/components/dashboard/inventory/inventory-client'

export const dynamic = 'force-dynamic'

export default async function DashboardInventoryPage() {
  const { user, allowed } = await checkDashboardPermission('inventory:read', '/dashboard/inventory')
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="inventory:read"
        moduleName="Inventory Control"
      />
    )
  }

  return <InventoryClient canWrite={hasPermission(user.role, 'inventory:write')} />
}
