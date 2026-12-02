import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { writeAuditLog } from '@/lib/commerce/audit'
import { getPayloadClient } from '@/lib/payload'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to export your personal data.', 401)
  }

  const payload = await getPayloadClient()
  const [userDoc, ordersRes, reviewsRes] = await Promise.all([
    payload.findByID({
      collection: 'users',
      id: user.id,
      user: user as never,
      overrideAccess: false,
      depth: 0,
    }),
    payload.find({
      collection: 'orders',
      overrideAccess: true,
      depth: 0,
      limit: 100,
      where: {
        or: [{ user: { equals: user.id } }, { email: { equals: user.email } }],
      },
    }),
    payload.find({
      collection: 'reviews',
      overrideAccess: true,
      depth: 0,
      limit: 100,
      where: { user: { equals: user.id } },
    }),
  ])

  const exportBundle = {
    exportedAt: new Date().toISOString(),
    dpdpNotice: 'Personal data export under Digital Personal Data Protection Act (India)',
    profile: {
      id: String((userDoc as unknown as Record<string, unknown>).id),
      name: userDoc.name,
      email: userDoc.email,
      phone: userDoc.phone ?? null,
      gstin: userDoc.gstin ?? null,
      storeCreditBalance: Number((userDoc as unknown as Record<string, unknown>).storeCreditBalance ?? 0),
      addresses: userDoc.addresses ?? [],
    },
    orders: (ordersRes.docs as unknown as Array<Record<string, unknown>>).map((o) => ({
      orderNumber: o.orderNumber,
      invoiceNumber: o.invoiceNumber,
      status: o.status,
      grandTotal: o.grandTotal,
      placedAt: o.placedAt,
      shippingAddress: o.shippingAddress,
    })),
    reviews: (reviewsRes.docs as unknown as Array<Record<string, unknown>>).map((r) => ({
      title: r.title,
      rating: r.rating,
      body: r.body,
      createdAt: r.createdAt,
    })),
  }

  return new Response(JSON.stringify(exportBundle, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="nexastore-dpdp-export-${user.id.slice(0, 8)}.json"`,
    },
  })
}

export async function POST() {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Please sign in to submit an erasure request.', 401)
  }

  const payload = await getPayloadClient()
  const requestedAt = new Date().toISOString()

  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: { dataDeletionRequestedAt: requestedAt },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'dpdp.deletion_request',
    entityType: 'users',
    entityId: user.id,
    summary: `Customer ${user.email} requested DPDP account & personal data deletion`,
  })

  return apiOk({
    requested: true,
    requestedAt,
    message:
      'Your DPDP account erasure request has been logged. Non-statutory profile data will be erased within 72 hours (GST tax invoices remain archived per Indian tax law).',
  })
}
