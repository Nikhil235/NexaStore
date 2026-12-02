import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { buildAnalyticsPayload } from '@/lib/commerce/analytics'
import { getPayloadClient } from '@/lib/payload'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'dashboard:view')) {
    return apiError('FORBIDDEN', 'Staff permissions required.', 403)
  }

  const payload = await getPayloadClient()
  const analytics = await buildAnalyticsPayload(
    payload,
    hasPermission(user.role, 'analytics:view'),
  )

  return apiOk(analytics)
}
