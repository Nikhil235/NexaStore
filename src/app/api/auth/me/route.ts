import { apiOk } from '@/lib/api-response'
import { appAuth, sanitizePublicUser } from '@/lib/app-auth'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  return apiOk({ user: user ? sanitizePublicUser(user) : null })
}
