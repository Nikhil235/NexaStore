import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { CouponsClient } from '@/components/dashboard/coupons/coupons-client'

export const dynamic = 'force-dynamic'

export default async function DashboardCouponsPage() {
  const { user, allowed } = await checkDashboardPermission(
    'coupons:manage',
    '/dashboard/coupons',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="coupons:manage"
        moduleName="Discounts & Coupons"
      />
    )
  }

  return <CouponsClient />
}
