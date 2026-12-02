import { hasPermission } from '@/lib/commerce/rbac'
import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { OrdersClient } from '@/components/dashboard/orders/orders-client'

export const dynamic = 'force-dynamic'

export default async function DashboardOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { user, allowed } = await checkDashboardPermission('orders:read', '/dashboard/orders')
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="orders:read"
        moduleName="Orders Operations"
      />
    )
  }

  const sp = await searchParams

  return (
    <OrdersClient
      canFulfill={hasPermission(user.role, 'orders:fulfill')}
      canRefund={hasPermission(user.role, 'orders:refund')}
      initialQuery={sp.q ?? ''}
    />
  )
}
