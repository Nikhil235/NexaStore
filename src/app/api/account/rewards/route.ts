import crypto from 'crypto'
import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to view your rewards and store credit.', 401)
  }

  const payload = await getPayloadClient()
  const doc = (await payload.findByID({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  let referralCode = typeof doc.referralCode === 'string' && doc.referralCode.trim() ? doc.referralCode.trim() : ''
  if (!referralCode) {
    const slugName = user.name.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'NEXA'
    referralCode = `${slugName}${crypto.randomBytes(2).toString('hex').toUpperCase()}`
    await payload.update({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
      data: { referralCode },
    })
  }

  const referredCountRes = await payload.count({
    collection: 'users',
    overrideAccess: true,
    where: { referredBy: { equals: referralCode } },
  })

  return apiOk({
    storeCreditBalance: Number(doc.storeCreditBalance ?? 0),
    referralCode,
    referredFriendsCount: Number(referredCountRes.totalDocs ?? 0),
    referralBonusAmount: 500,
  })
}
