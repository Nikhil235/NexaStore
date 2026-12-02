import { apiOk } from '@/lib/api-response'
import { getCachedStoreSettings } from '@/lib/commerce/cache'
import { checkLiveCourierServiceability } from '@/lib/commerce/pincode'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const pincode = searchParams.get('pincode') ?? ''
  const settings = await getCachedStoreSettings()
  const result = await checkLiveCourierServiceability(pincode, settings)
  return apiOk(result)
}
