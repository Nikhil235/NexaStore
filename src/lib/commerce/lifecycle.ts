import 'server-only'
import { extractRelationId } from '@/access/roles'
import { getPayloadClient } from '@/lib/payload'
import { buildEmailStoreContext, sendTransactionalEmail } from './email'
import {
  renderAbandonedCartEmail,
  renderBackInStockEmail,
  renderReviewRequestEmail,
} from './email-templates'
import { sendWhatsAppMessage } from './whatsapp'

export async function runAbandonedCartRecovery(): Promise<{
  scanned: number
  sentStep1: number
  sentStep2: number
}> {
  const payload = await getPayloadClient()
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const res = await payload.find({
    collection: 'carts',
    overrideAccess: true,
    depth: 1,
    limit: 100,
    where: {
      and: [
        { status: { equals: 'active' } },
        { updatedAt: { less_than: oneHourAgo } },
      ],
    },
  })

  const storeCtx = await buildEmailStoreContext()
  let sentStep1 = 0
  let sentStep2 = 0

  for (const cart of res.docs as unknown as Array<Record<string, unknown>>) {
    const itemsRaw = Array.isArray(cart.items) ? (cart.items as Array<Record<string, unknown>>) : []
    if (itemsRaw.length === 0) continue

    const userObj =
      cart.user && typeof cart.user === 'object' ? (cart.user as Record<string, unknown>) : null
    const email =
      (typeof cart.recoveryEmail === 'string' && cart.recoveryEmail.trim()) ||
      (typeof userObj?.email === 'string' && userObj.email.trim()) ||
      ''
    if (!email) continue

    const phone =
      (typeof cart.recoveryPhone === 'string' && cart.recoveryPhone.trim()) ||
      (typeof userObj?.phone === 'string' && userObj.phone.trim()) ||
      ''

    const updatedAt = String(cart.updatedAt ?? '')
    const sent1 = Boolean(cart.abandonedEmail1SentAt)
    const sent2 = Boolean(cart.abandonedEmail2SentAt)

    const step: 1 | 2 | null = !sent1
      ? 1
      : !sent2 && updatedAt && updatedAt < oneDayAgo
        ? 2
        : null
    if (!step) continue

    const itemsSummary = itemsRaw.map((entry) => {
      const p = entry.product && typeof entry.product === 'object' ? (entry.product as Record<string, unknown>) : null
      const v = entry.variant && typeof entry.variant === 'object' ? (entry.variant as Record<string, unknown>) : null
      return {
        title: String(p?.title || 'NexaStore Item'),
        variantTitle: v?.title ? String(v.title) : undefined,
        price: Number(v?.price ?? entry.unitPriceSnapshot ?? 0),
        quantity: Number(entry.quantity ?? 1),
      }
    })

    const rendered = renderAbandonedCartEmail({ items: itemsSummary, step, storeInput: storeCtx })
    await sendTransactionalEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: `abandoned-cart:${String(cart.id)}:step-${step}`,
      eventType: `abandoned_cart_step_${step}`,
    })

    if (phone && step === 1) {
      await sendWhatsAppMessage({
        to: phone,
        templateKey: 'abandoned_cart',
        dedupeKey: `wa-abandoned:${String(cart.id)}`,
        text: `NexaStore: You left ${itemsSummary[0]?.title || 'items'} in your bag. Complete checkout with code NEXA10 for 10% off above ₹2,999.`,
      })
    }

    await payload.update({
      collection: 'carts',
      id: String(cart.id),
      overrideAccess: true,
      data:
        step === 1
          ? { abandonedEmail1SentAt: new Date().toISOString() }
          : { abandonedEmail2SentAt: new Date().toISOString() },
    })

    if (step === 1) sentStep1++
    else sentStep2++
  }

  return { scanned: res.docs.length, sentStep1, sentStep2 }
}

export async function runPostDeliveryReviewRequests(): Promise<{
  scanned: number
  sent: number
}> {
  const payload = await getPayloadClient()
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const res = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    limit: 100,
    where: {
      and: [
        { status: { equals: 'delivered' } },
        { 'shipment.deliveredAt': { less_than: sevenDaysAgo } },
      ],
    },
  })

  const storeCtx = await buildEmailStoreContext()
  let sent = 0

  for (const order of res.docs as unknown as Array<Record<string, unknown>>) {
    if (order.reviewRequestSentAt) continue
    const email = String(order.email ?? '').trim()
    if (!email) continue

    const items = Array.isArray(order.items)
      ? (order.items as Array<Record<string, unknown>>).map((i) => ({
          titleSnapshot: String(i.titleSnapshot ?? 'NexaStore Product'),
        }))
      : []
    const ship =
      order.shippingAddress && typeof order.shippingAddress === 'object'
        ? (order.shippingAddress as Record<string, unknown>)
        : {}

    const orderNumber = String(order.orderNumber)
    const rendered = renderReviewRequestEmail({
      orderNumber,
      customerName: ship.fullName ? String(ship.fullName) : undefined,
      items,
      storeInput: storeCtx,
    })

    await sendTransactionalEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: `review-request:${orderNumber}`,
      eventType: 'post_delivery_review_request',
      orderNumber,
    })

    await payload.update({
      collection: 'orders',
      id: String(order.id),
      overrideAccess: true,
      data: { reviewRequestSentAt: new Date().toISOString() },
    })
    sent++
  }

  return { scanned: res.docs.length, sent }
}

export async function notifyBackInStockSubscribers(params: {
  variantId: string
  productId?: string
}): Promise<{ notified: number }> {
  const payload = await getPayloadClient()
  const variant = (await payload.findByID({
    collection: 'product-variants',
    id: params.variantId,
    overrideAccess: true,
    depth: 1,
  })) as unknown as Record<string, unknown>

  const stock = Number(variant.stock ?? 0) - Number(variant.reservedStock ?? 0)
  if (stock <= 0) return { notified: 0 }

  const prodObj =
    variant.product && typeof variant.product === 'object'
      ? (variant.product as Record<string, unknown>)
      : null
  const productId = String(prodObj?.id || extractRelationId(variant.product) || params.productId || '')
  if (!productId) return { notified: 0 }

  const alerts = await payload.find({
    collection: 'stock-alerts',
    overrideAccess: true,
    depth: 0,
    limit: 100,
    where: {
      and: [
        { status: { equals: 'pending' } },
        {
          or: [
            { variant: { equals: params.variantId } },
            { product: { equals: productId } },
          ],
        },
      ],
    },
  })

  if (alerts.docs.length === 0) return { notified: 0 }

  const storeCtx = await buildEmailStoreContext()
  const productTitle = String(prodObj?.title ?? 'NexaStore Edition')
  const productSlug = String(prodObj?.slug ?? '')
  const variantTitle = String(variant.title ?? '')
  const price = Number(variant.price ?? prodObj?.basePrice ?? 0)

  let notified = 0
  for (const alert of alerts.docs as unknown as Array<Record<string, unknown>>) {
    const email = String(alert.email ?? '').trim()
    if (!email) continue

    const rendered = renderBackInStockEmail({
      productTitle,
      productSlug,
      variantTitle,
      price,
      storeInput: storeCtx,
    })

    await sendTransactionalEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: `back-in-stock:${String(alert.id)}:${params.variantId}`,
      eventType: 'back_in_stock_alert',
    })

    const phone = String(alert.phone ?? '').trim()
    if (phone) {
      await sendWhatsAppMessage({
        to: phone,
        templateKey: 'back_in_stock',
        dedupeKey: `wa-stock:${String(alert.id)}:${params.variantId}`,
        text: `NexaStore: ${productTitle} (${variantTitle}) is back in stock!`,
      })
    }

    await payload.update({
      collection: 'stock-alerts',
      id: String(alert.id),
      overrideAccess: true,
      data: {
        status: 'notified',
        notifiedAt: new Date().toISOString(),
      },
    })
    notified++
  }

  return { notified }
}
