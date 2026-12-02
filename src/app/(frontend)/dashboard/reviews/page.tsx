import { checkDashboardPermission } from '@/lib/dashboard-auth'
import { PermissionDenied } from '@/components/dashboard/ui/permission-denied'
import { ReviewsClient } from '@/components/dashboard/reviews/reviews-client'

export const dynamic = 'force-dynamic'

export default async function DashboardReviewsPage() {
  const { user, allowed } = await checkDashboardPermission(
    'reviews:moderate',
    '/dashboard/reviews',
  )
  if (!allowed) {
    return (
      <PermissionDenied
        role={user.role}
        requiredPermission="reviews:moderate"
        moduleName="Review Moderation"
      />
    )
  }

  return <ReviewsClient />
}
