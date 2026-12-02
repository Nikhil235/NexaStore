import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { runPostDeliveryReviewRequests } from '@/lib/commerce/lifecycle'
import { hasPermission } from '@/lib/commerce/rbac'

async function isAuthorizedCron(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim()
  const auth = request.headers.get('authorization')
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true
  const user = await appAuth.getCurrentUser()
  return Boolean(user && hasPermission(user.role, 'settings:manage'))
}

export async function POST(request: Request) {
  if (!(await isAuthorizedCron(request))) {
    return apiError('UNAUTHORIZED', 'Valid CRON_SECRET or admin authorization required.', 401)
  }
  const result = await runPostDeliveryReviewRequests()
  return apiOk({ ...result, ranAt: new Date().toISOString() })
}

export async function GET(request: Request) {
  return POST(request)
}
