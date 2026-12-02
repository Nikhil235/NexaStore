import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { releaseExpiredReservations } from '@/lib/commerce/inventory'
import { hasPermission } from '@/lib/commerce/rbac'

async function isAuthorizedCron(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim()
  const auth = request.headers.get('authorization')
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true
  const user = await appAuth.getCurrentUser()
  return Boolean(user && hasPermission(user.role, 'inventory:write'))
}

export async function POST(request: Request) {
  if (!(await isAuthorizedCron(request))) {
    return apiError('UNAUTHORIZED', 'Valid CRON_SECRET or staff authorization required.', 401)
  }
  const released = await releaseExpiredReservations()
  return apiOk({ releasedCount: released, ranAt: new Date().toISOString() })
}

export async function GET(request: Request) {
  return POST(request)
}
