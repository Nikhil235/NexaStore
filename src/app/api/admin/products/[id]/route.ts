import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'

const patchSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  slug: z.string().trim().min(2).max(160).optional(),
  status: z.enum(['draft', 'active', 'archived']).optional(),
  category: z.string().min(1).optional(),
  brand: z.string().optional().nullable(),
  collections: z.array(z.string()).optional(),
  shortDescription: z.string().trim().min(5).max(400).optional(),
  description: z.string().trim().min(10).max(4000).optional(),
  codEligible: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isNewArrival: z.boolean().optional(),
  isBestSeller: z.boolean().optional(),
  hsnCode: z.string().trim().min(4).max(12).optional(),
  gstRate: z.enum(['0', '5', '12', '18', '28']).optional(),
  returnWindowDays: z.coerce.number().int().min(0).max(90).optional(),
  warranty: z.string().trim().max(160).optional(),
  productTags: z.array(z.string().trim().min(1)).optional(),
  images: z
    .array(
      z.object({
        image: z.string().min(1),
        alt: z.string().trim().optional(),
        isPrimary: z.boolean().optional(),
      }),
    )
    .optional(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  variantUpdates: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().trim().min(1).max(100).optional(),
        price: z.coerce.number().positive(),
        compareAtPrice: z.coerce.number().min(0).optional().nullable(),
        costPrice: z.coerce.number().min(0).optional().nullable(),
        stock: z.coerce.number().int().min(0),
        lowStockThreshold: z.coerce.number().int().min(0).optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .optional(),
  newVariants: z
    .array(
      z.object({
        sku: z.string().trim().min(3).max(40),
        title: z.string().trim().min(2).max(100),
        optionColor: z.string().trim().max(40).optional(),
        colorHex: z.string().trim().max(20).optional(),
        optionEdition: z.string().trim().max(60).optional(),
        price: z.coerce.number().positive(),
        compareAtPrice: z.coerce.number().min(0).optional().nullable(),
        costPrice: z.coerce.number().min(0).optional().nullable(),
        stock: z.coerce.number().int().min(0).default(0),
        lowStockThreshold: z.coerce.number().int().min(0).default(5),
      }),
    )
    .optional(),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'products:write')) {
    return apiError('FORBIDDEN', 'Catalog write permissions required.', 403)
  }
  const { id } = await context.params
  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = patchSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid product update.', 422, formatZodError(validation.error))
  }

  const payload = await getPayloadClient()
  const before = (await payload.findByID({
    collection: 'products',
    id,
    user: user as never,
    overrideAccess: false,
    depth: 0,
  })) as unknown as Record<string, unknown>

  const { variantUpdates, newVariants, productTags, images, brand, ...restFields } = validation.data

  const productData: Record<string, unknown> = {
    ...restFields,
    ...(brand !== undefined ? { brand: brand || null } : {}),
    ...(productTags !== undefined ? { productTags: productTags.map((tag) => ({ tag })) } : {}),
    ...(images !== undefined
      ? {
          images: images.map((img, idx) => ({
            image: img.image,
            alt: img.alt || restFields.title || String(before.title ?? ''),
            isPrimary: img.isPrimary ?? idx === 0,
          })),
        }
      : {}),
  }

  const updated = await payload.update({
    collection: 'products',
    id,
    user: user as never,
    overrideAccess: false,
    data: productData,
  })

  if (variantUpdates) {
    for (const vu of variantUpdates) {
      await payload.update({
        collection: 'product-variants',
        id: vu.id,
        user: user as never,
        overrideAccess: false,
        data: {
          ...(vu.title ? { title: vu.title } : {}),
          price: vu.price,
          compareAtPrice: vu.compareAtPrice ?? null,
          ...(vu.costPrice !== undefined ? { costPrice: vu.costPrice } : {}),
          stock: vu.stock,
          ...(vu.lowStockThreshold !== undefined ? { lowStockThreshold: vu.lowStockThreshold } : {}),
          ...(vu.isActive !== undefined ? { isActive: vu.isActive } : {}),
        },
      })
    }
  }

  if (newVariants) {
    for (const nv of newVariants) {
      await payload.create({
        collection: 'product-variants',
        user: user as never,
        overrideAccess: false,
        data: {
          product: id,
          sku: nv.sku.toUpperCase(),
          title: nv.title,
          ...(nv.optionColor ? { optionColor: nv.optionColor } : {}),
          ...(nv.colorHex ? { colorHex: nv.colorHex } : {}),
          ...(nv.optionEdition ? { optionEdition: nv.optionEdition } : {}),
          price: nv.price,
          compareAtPrice: nv.compareAtPrice ?? undefined,
          ...(nv.costPrice !== undefined && nv.costPrice !== null ? { costPrice: nv.costPrice } : {}),
          stock: nv.stock,
          reservedStock: 0,
          lowStockThreshold: nv.lowStockThreshold ?? 5,
          isActive: true,
        },
      })
    }
  }

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'product.update',
    entityType: 'products',
    entityId: id,
    summary: `Updated product "${(updated as unknown as { title: string }).title}"`,
    before: { status: before.status, title: before.title },
    after: validation.data,
  })

  return apiOk({ product: updated })
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'products:write')) {
    return apiError('FORBIDDEN', 'Catalog write permissions required.', 403)
  }

  const { id } = await context.params
  const { searchParams } = new URL(request.url)
  const hard = searchParams.get('hard') === 'true'

  const payload = await getPayloadClient()

  if (hard && (user.role === 'admin' || user.role === 'super_admin')) {
    try {
      const childVars = await payload.find({
        collection: 'product-variants',
        overrideAccess: true,
        depth: 0,
        limit: 100,
        where: { product: { equals: id } },
      })
      for (const v of childVars.docs) {
        await payload.delete({
          collection: 'product-variants',
          id: String(v.id),
          user: user as never,
          overrideAccess: false,
        })
      }
      await payload.delete({
        collection: 'products',
        id,
        user: user as never,
        overrideAccess: false,
      })
      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'product.delete',
        entityType: 'products',
        entityId: id,
        summary: `Deleted product ${id}`,
      })
      return apiOk({ deleted: true, id })
    } catch {
      return apiError(
        'PRODUCT_IN_USE',
        'Cannot permanently delete a product referenced by orders or stock movements; archive it instead.',
        409,
      )
    }
  }

  const archived = await payload.update({
    collection: 'products',
    id,
    user: user as never,
    overrideAccess: false,
    data: { status: 'archived' },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'product.archive',
    entityType: 'products',
    entityId: id,
    summary: `Archived product "${(archived as unknown as { title: string }).title}"`,
  })

  return apiOk({ archived: true, product: archived })
}
