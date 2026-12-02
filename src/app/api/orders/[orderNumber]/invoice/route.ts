import { extractRelationId } from '@/access/roles'
import { apiError } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getCachedStoreSettings } from '@/lib/commerce/cache'
import { buildGstInvoicePdfBuffer, type PdfInvoiceOrder } from '@/lib/commerce/pdf-invoice'
import { isStaffRole } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'

export async function GET(
  request: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  const { orderNumber } = await context.params
  const { searchParams } = new URL(request.url)
  const emailParam = searchParams.get('email')?.trim().toLowerCase()
  const requestedType = searchParams.get('type') === 'credit_note' ? 'credit_note' : 'invoice'

  const user = await appAuth.getCurrentUser()
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'orders',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { orderNumber: { equals: orderNumber.trim().toUpperCase() } },
  })
  const order = res.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) {
    return apiError('NOT_FOUND', 'Order not found.', 404)
  }

  const ownerId = extractRelationId(order.user)
  const orderEmail = String(order.email ?? '').toLowerCase()
  const isStaff = isStaffRole(user?.role)
  const isOwner = Boolean(
    user && ((ownerId && String(ownerId) === user.id) || user.email.toLowerCase() === orderEmail),
  )
  const hasMatchingEmail = Boolean(emailParam && emailParam === orderEmail)

  if (!isStaff && !isOwner && !hasMatchingEmail) {
    return apiError('FORBIDDEN', 'You do not have permission to download this GST document.', 403)
  }

  const settings = await getCachedStoreSettings()
  const pdf = buildGstInvoicePdfBuffer(
    order as unknown as PdfInvoiceOrder,
    {
      storeName: settings.storeName,
      storeGstin: settings.storeGstin,
      warehouseAddress: settings.warehouseAddress,
    },
    requestedType,
  )

  const filenamePrefix = requestedType === 'credit_note' ? 'GST-Credit-Note' : 'GST-Invoice'
  const docCode = String(
    requestedType === 'credit_note'
      ? order.creditNoteNumber || order.orderNumber
      : order.invoiceNumber || order.orderNumber,
  ).replace(/[^A-Za-z0-9_-]/g, '')

  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filenamePrefix}-${docCode}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
