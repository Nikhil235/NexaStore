import { z } from 'zod'
import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import {
  buildEmptyHydratedCart,
  findActiveCartRecord,
  findExistingActiveCartRecord,
  getExistingCartSessionId,
  getOrCreateCartSessionId,
  hydrateCart,
} from '@/lib/commerce/cart'
import { getPayloadClient } from '@/lib/payload'

export async function GET() {
  const [user, sessionId] = await Promise.all([
    appAuth.getCurrentUser(),
    getExistingCartSessionId(),
  ])

  if (!user && !sessionId) {
    return apiOk({ cart: await buildEmptyHydratedCart('') })
  }

  const cartDoc = await findExistingActiveCartRecord(user?.id ?? null, sessionId)
  if (!cartDoc) {
    return apiOk({ cart: await buildEmptyHydratedCart(sessionId ?? '') })
  }

  const hydrated = await hydrateCart(cartDoc)
  return apiOk({ cart: hydrated })
}

export async function DELETE() {
  const [user, sessionId] = await Promise.all([
    appAuth.getCurrentUser(),
    getOrCreateCartSessionId(),
  ])
  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)
  const payload = await getPayloadClient()
  const updated = (await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    depth: 0,
    data: { items: [], couponCode: null },
  })) as unknown as Record<string, unknown>
  const hydrated = await hydrateCart(updated, { skipReservationCleanup: true })
  return apiOk({ cart: hydrated })
}

const recoveryPatchSchema = z.object({
  email: z.string().trim().email().toLowerCase().optional(),
  phone: z.string().trim().max(20).optional(),
})

export async function PATCH(request: Request) {
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = recoveryPatchSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid cart recovery contact.', 422)
  }

  const user = await appAuth.getCurrentUser()
  const sessionId = await getExistingCartSessionId()
  if (!user && !sessionId) {
    return apiOk({ updated: false })
  }

  const cartDoc = await findExistingActiveCartRecord(user?.id ?? null, sessionId)
  if (!cartDoc) {
    return apiOk({ updated: false })
  }

  const payload = await getPayloadClient()
  await payload.update({
    collection: 'carts',
    id: String(cartDoc.id),
    overrideAccess: true,
    data: {
      ...(validation.data.email ? { recoveryEmail: validation.data.email } : {}),
      ...(validation.data.phone ? { recoveryPhone: validation.data.phone } : {}),
    },
  })

  return apiOk({ updated: true })
}
