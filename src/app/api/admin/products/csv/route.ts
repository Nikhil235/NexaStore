import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'products:read')) {
    return apiError('FORBIDDEN', 'Catalog permissions required.', 403)
  }

  const payload = await getPayloadClient()
  const variants = await payload.find({
    collection: 'product-variants',
    overrideAccess: true,
    depth: 1,
    limit: 300,
  })

  const header = 'sku,product_title,variant_title,price_inr,compare_at_inr,stock,low_stock_threshold,hsn_code,gst_rate'
  const rows = (variants.docs as unknown as Array<Record<string, unknown>>).map((v) => {
    const p = v.product && typeof v.product === 'object' ? (v.product as Record<string, unknown>) : null
    const esc = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`
    return [
      esc(v.sku),
      esc(p?.title ?? ''),
      esc(v.title),
      Number(v.price ?? 0),
      Number(v.compareAtPrice ?? 0),
      Number(v.stock ?? 0),
      Number(v.lowStockThreshold ?? 5),
      esc(p?.hsnCode ?? '8518'),
      esc(p?.gstRate ?? '18'),
    ].join(',')
  })

  const csv = [header, ...rows].join('\n')
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="nexastore-catalog.csv"',
    },
  })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'products:write')) {
    return apiError('FORBIDDEN', 'Catalog write permissions required.', 403)
  }

  const parsedBody = await parseJsonBody<{ csv?: string }>(request)
  if (!parsedBody.ok) return parsedBody.response
  const csvText = (parsedBody.body.csv ?? '').trim()
  if (!csvText) {
    return apiError('EMPTY_CSV', 'Provide CSV rows with columns: sku,price_inr,stock', 400)
  }

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) {
    return apiError('INVALID_CSV', 'CSV must include a header row and at least one data row.', 422)
  }

  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase())
  const skuIdx = headers.indexOf('sku')
  const priceIdx = headers.indexOf('price_inr')
  const stockIdx = headers.indexOf('stock')

  if (skuIdx < 0 || (priceIdx < 0 && stockIdx < 0)) {
    return apiError('INVALID_CSV_HEADERS', 'CSV requires "sku" and at least "price_inr" or "stock" columns.', 422)
  }

  const payload = await getPayloadClient()
  let updatedCount = 0
  const errors: string[] = []

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim())
    const sku = cols[skuIdx]?.toUpperCase()
    if (!sku) continue
    const match = await payload.find({
      collection: 'product-variants',
      overrideAccess: true,
      limit: 1,
      where: { sku: { equals: sku } },
    })
    if (!match.docs[0]) {
      errors.push(`Row ${i + 1}: SKU ${sku} not found`)
      continue
    }
    const updateData: Record<string, number> = {}
    if (priceIdx >= 0 && cols[priceIdx]) {
      const price = Number(cols[priceIdx])
      if (Number.isFinite(price) && price > 0) updateData.price = price
    }
    if (stockIdx >= 0 && cols[stockIdx] !== undefined && cols[stockIdx] !== '') {
      const stock = Number(cols[stockIdx])
      if (Number.isInteger(stock) && stock >= 0) updateData.stock = stock
    }
    if (Object.keys(updateData).length > 0) {
      await payload.update({
        collection: 'product-variants',
        id: String(match.docs[0].id),
        user: user as never,
        overrideAccess: false,
        data: updateData,
      })
      updatedCount += 1
    }
  }

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'catalog.csv_import',
    entityType: 'product-variants',
    entityId: 'bulk',
    summary: `Updated ${updatedCount} variant(s) via bulk CSV import`,
  })

  return apiOk({ updatedCount, errors })
}
