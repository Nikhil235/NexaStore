import { buildAnalyticsPayload } from '@/lib/commerce/analytics'
import { hasPermission } from '@/lib/commerce/rbac'
import { requireDashboardStaff } from '@/lib/dashboard-auth'
import { getPayloadClient } from '@/lib/payload'
import { OverviewClient } from '@/components/dashboard/overview/overview-client'

export const dynamic = 'force-dynamic'

export default async function DashboardOverviewPage() {
  const user = await requireDashboardStaff('/dashboard')
  const payload = await getPayloadClient()
  const initialData = await buildAnalyticsPayload(
    payload,
    hasPermission(user.role, 'analytics:view'),
  )

  return <OverviewClient initialData={initialData} userRole={user.role} />
}
