import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { checkoutQuoteSchema } from '@/lib/validation/schemas'
import {
  findActiveCartRecord,
  getOrCreateCartSessionId,
  hydrateCart,
} from '@/lib/commerce/cart'
import { getCachedStoreSettings } from '@/lib/commerce/cache'

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = checkoutQuoteSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid quote parameters.', 422, formatZodError(validation.error))
  }

  const user = await appAuth.getCurrentUser()
  const sessionId = await getOrCreateCartSessionId()
  const cartDoc = await findActiveCartRecord(user?.id ?? null, sessionId)

  const [hydrated, settings] = await Promise.all([
    hydrateCart(cartDoc, {
      shippingState: validation.data.shippingState,
      pincode: validation.data.pincode,
      shippingMethod: validation.data.shippingMethod,
      paymentMethod: validation.data.paymentMethod,
      overrideCouponCode:
        validation.data.couponCode !== undefined ? validation.data.couponCode : undefined,
    }),
    getCachedStoreSettings(),
  ])

  return apiOk({
    cart: hydrated,
    shippingConfig: {
      freeShippingThreshold: settings.freeShippingThreshold,
      standardShippingFee: settings.standardShippingFee,
      expressShippingFee: settings.expressShippingFee,
      standardEtaDays: settings.standardEtaDays,
      expressEtaDays: settings.expressEtaDays,
      codEnabled: settings.codEnabled,
      codFee: settings.codFee,
      codMinOrder: settings.codMinOrder,
      codMaxOrder: settings.codMaxOrder,
      allowGuestCheckout: settings.allowGuestCheckout,
    },
  })
}
