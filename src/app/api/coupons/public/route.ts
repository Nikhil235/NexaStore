import { apiOk } from '@/lib/api-response'
import { getPayloadClient } from '@/lib/payload'

export async function GET() {
  const payload = await getPayloadClient()
  const now = Date.now()
  const res = await payload.find({
    collection: 'coupons',
    overrideAccess: true,
    depth: 0,
    limit: 20,
    where: { isActive: { equals: true } },
    sort: 'minOrderAmount',
  })

  const coupons = (res.docs as unknown as Array<Record<string, unknown>>)
    .filter((c) => {
      if (c.startsAt && new Date(String(c.startsAt)).getTime() > now) return false
      if (c.expiresAt && new Date(String(c.expiresAt)).getTime() < now) return false
      if (typeof c.maxUses === 'number' && Number(c.usedCount ?? 0) >= c.maxUses) return false
      return true
    })
    .map((c) => ({
      code: String(c.code),
      description: String(c.description || ''),
      type: (c.type as 'percentage' | 'fixed') ?? 'percentage',
      value: Number(c.value ?? 0),
      maxDiscountAmount: typeof c.maxDiscountAmount === 'number' ? c.maxDiscountAmount : null,
      minOrderAmount: Number(c.minOrderAmount ?? 0),
    }))

  return apiOk({ coupons })
}
