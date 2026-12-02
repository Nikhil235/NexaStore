import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'customers:read')) {
    return apiError('FORBIDDEN', 'Customer read permissions required.', 403)
  }

  const { id } = await context.params
  const payload = await getPayloadClient()

  try {
    const [customerDoc, ordersRes] = await Promise.all([
      payload.findByID({
        collection: 'users',
        id,
        overrideAccess: true,
        depth: 0,
      }),
      payload.find({
        collection: 'orders',
        overrideAccess: true,
        sort: '-placedAt',
        limit: 50,
        depth: 0,
        where: { user: { equals: id } },
      }),
    ])

    const c = customerDoc as unknown as Record<string, unknown>
    return apiOk({
      customer: {
        id: String(c.id),
        name: String(c.name ?? ''),
        email: String(c.email ?? ''),
        phone: String(c.phone ?? ''),
        role: String(c.role ?? 'customer'),
        status: String(c.status ?? 'active'),
        gstin: String(c.gstin ?? ''),
        emailVerified: Boolean(c.emailVerified),
        addresses: Array.isArray(c.addresses) ? c.addresses : [],
        createdAt: String(c.createdAt ?? ''),
      },
      orders: (ordersRes.docs as unknown as Array<Record<string, unknown>>).map((o) => ({
        id: String(o.id),
        orderNumber: String(o.orderNumber ?? ''),
        status: String(o.status ?? ''),
        paymentStatus: String(o.paymentStatus ?? ''),
        paymentMethod: String(o.paymentMethod ?? ''),
        grandTotal: Number(o.grandTotal ?? 0),
        placedAt: String(o.placedAt ?? o.createdAt ?? ''),
      })),
    })
  } catch {
    return apiError('NOT_FOUND', 'Customer not found.', 404)
  }
}
