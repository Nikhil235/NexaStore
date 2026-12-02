import { apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'

export async function POST() {
  await appAuth.logout()
  return apiOk({ loggedOut: true })
}
