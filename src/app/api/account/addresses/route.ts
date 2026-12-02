import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { addressSchema } from '@/lib/validation/schemas'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user) return apiError('UNAUTHORIZED', 'Authentication required.', 401)
  return apiOk({ addresses: user.addresses ?? [] })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user) return apiError('UNAUTHORIZED', 'Authentication required.', 401)

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = addressSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Please check the address fields.', 422, formatZodError(validation.error))
  }

  const existing = (user.addresses ?? []).map((a) => ({
    label: a.label ?? 'Home',
    fullName: a.fullName,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2 ?? '',
    landmark: a.landmark ?? '',
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    country: a.country ?? 'India',
    isDefaultShipping: validation.data.isDefaultShipping ? false : Boolean(a.isDefaultShipping),
    isDefaultBilling: validation.data.isDefaultBilling ? false : Boolean(a.isDefaultBilling),
  }))

  const nextAddresses = [
    ...existing,
    {
      ...validation.data,
      isDefaultShipping: existing.length === 0 ? true : validation.data.isDefaultShipping,
      isDefaultBilling: existing.length === 0 ? true : validation.data.isDefaultBilling,
    },
  ]

  const payload = await getPayloadClient()
  const updated = (await payload.update({
    collection: 'users',
    id: user.id,
    user: user as never,
    overrideAccess: false,
    data: { addresses: nextAddresses },
  })) as unknown as { addresses?: unknown[] }

  return apiOk({ addresses: updated.addresses ?? [] }, null, 201)
}

export async function DELETE(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user) return apiError('UNAUTHORIZED', 'Authentication required.', 401)

  const { searchParams } = new URL(request.url)
  const addressId = searchParams.get('id')
  if (!addressId) return apiError('MISSING_ID', 'Address ID is required.', 400)

  const remaining = (user.addresses ?? [])
    .filter((a) => a.id !== addressId)
    .map((a) => ({
      label: a.label ?? 'Home',
      fullName: a.fullName,
      phone: a.phone,
      line1: a.line1,
      line2: a.line2 ?? '',
      landmark: a.landmark ?? '',
      city: a.city,
      state: a.state,
      pincode: a.pincode,
      country: a.country ?? 'India',
      isDefaultShipping: Boolean(a.isDefaultShipping),
      isDefaultBilling: Boolean(a.isDefaultBilling),
    }))

  const payload = await getPayloadClient()
  const updated = (await payload.update({
    collection: 'users',
    id: user.id,
    user: user as never,
    overrideAccess: false,
    data: { addresses: remaining },
  })) as unknown as { addresses?: unknown[] }

  return apiOk({ addresses: updated.addresses ?? [] })
}
