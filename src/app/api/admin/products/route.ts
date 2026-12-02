import { z } from 'zod'
import type { Where } from 'payload'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'

const createVariantInputSchema = z.object({
  sku: z.string().trim().min(3).max(40),
  title: z.string().trim().min(2).max(100).default('Standard Edition'),
  optionColor: z.string().trim().max(40).optional(),
  colorHex: z.string().trim().max(20).optional(),
  optionEdition: z.string().trim().max(60).optional(),
  price: z.coerce.number().positive(),
  compareAtPrice: z.coerce.number().min(0).optional().nullable(),
  costPrice: z.coerce.number().min(0).optional().nullable(),
  stock: z.coerce.number().int().min(0).default(10),
  lowStockThreshold: z.coerce.number().int().min(0).default(5),
})

const createProductSchema = z.object({
  title: z.string().trim().min(3).max(160),
  slug: z.string().trim().min(2).max(160).optional(),
  category: z.string().min(1),
  brand: z.string().optional().nullable(),
  collections: z.array(z.string()).optional(),
  shortDescription: z.string().trim().min(5).max(400),
  description: z.string().trim().min(10).max(4000),
  hsnCode: z.string().trim().min(4).max(12).default('8518'),
  gstRate: z.enum(['0', '5', '12', '18', '28']).default('18'),
  returnWindowDays: z.coerce.number().int().min(0).max(90).default(14),
  warranty: z.string().trim().max(160).optional(),
  status: z.enum(['draft', 'active', 'archived']).default('active'),
  codEligible: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
  isBestSeller: z.boolean().default(false),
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
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  // Single-variant shorthand (backward-compatible)
  sku: z.string().trim().min(3).max(40).optional(),
  variantTitle: z.string().trim().min(2).max(100).optional(),
  price: z.coerce.number().positive().optional(),
  compareAtPrice: z.coerce.number().min(0).optional().nullable(),
  stock: z.coerce.number().int().min(0).optional(),
  // Optional multi-variant list
  variants: z.array(createVariantInputSchema).optional(),
})

export async function GET(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'products:read')) {
    return apiError('FORBIDDEN', 'Catalog read permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const status = searchParams.get('status')
  const category = searchParams.get('category')
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 25) || 25))

  const conditions: Where[] = []
  if (status && status !== 'all') {
    conditions.push({ status: { equals: status } })
  }
  if (category && category !== 'all') {
    conditions.push({ category: { equals: category } })
  }
  if (q) {
    conditions.push({
      or: [{ title: { contains: q } }, { slug: { contains: q } }, { hsnCode: { contains: q } }],
    })
  }

  const payload = await getPayloadClient()
  const [prodRes, varRes, catRes, brandRes, colRes, mediaRes] = await Promise.all([
    payload.find({
      collection: 'products',
      user: user as never,
      overrideAccess: false,
      depth: 1,
      page,
      limit,
      sort: '-updatedAt',
      ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
    }),
    payload.find({
      collection: 'product-variants',
      user: user as never,
      overrideAccess: false,
      depth: 0,
      limit: 500,
    }),
    payload.find({ collection: 'categories', overrideAccess: true, depth: 0, limit: 100 }),
    payload.find({ collection: 'brands', overrideAccess: true, depth: 0, limit: 100 }),
    payload.find({ collection: 'collections', overrideAccess: true, depth: 0, limit: 100 }),
    payload.find({ collection: 'media', overrideAccess: true, depth: 0, limit: 100, sort: '-createdAt' }),
  ])

  return apiOk(
    {
      products: prodRes.docs,
      variants: varRes.docs,
      categories: catRes.docs,
      brands: brandRes.docs,
      collections: colRes.docs,
      media: mediaRes.docs,
    },
    {
      page: prodRes.page ?? page,
      limit: prodRes.limit ?? limit,
      total: prodRes.totalDocs,
      totalDocs: prodRes.totalDocs,
      totalPages: prodRes.totalPages,
    },
  )
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'products:write')) {
    return apiError('FORBIDDEN', 'Catalog write permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = createProductSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid product data.', 422, formatZodError(validation.error))
  }

  const d = validation.data
  const variantsToCreate =
    d.variants && d.variants.length > 0
      ? d.variants
      : d.sku && d.price
        ? [
            {
              sku: d.sku,
              title: d.variantTitle || 'Standard Edition',
              price: d.price,
              compareAtPrice: d.compareAtPrice ?? undefined,
              stock: d.stock ?? 10,
              lowStockThreshold: 5,
            },
          ]
        : []

  if (variantsToCreate.length === 0) {
    return apiError('VALIDATION_ERROR', 'At least one SKU variant is required.', 422)
  }

  const slug = (d.slug || d.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  const lowestPrice = Math.min(...variantsToCreate.map((v) => v.price))
  const initialTotalStock = variantsToCreate.reduce((s, v) => s + v.stock, 0)

  const payload = await getPayloadClient()
  let product: Awaited<ReturnType<typeof payload.create>>
  const createdVariants = []
  try {
    product = await payload.create({
      collection: 'products',
      user: user as never,
      overrideAccess: false,
      data: {
        title: d.title,
        slug,
        category: d.category,
        ...(d.brand ? { brand: d.brand } : {}),
        ...(d.collections && d.collections.length > 0 ? { collections: d.collections } : {}),
        shortDescription: d.shortDescription,
        description: d.description,
        hsnCode: d.hsnCode,
        gstRate: d.gstRate,
        returnWindowDays: d.returnWindowDays,
        ...(d.warranty ? { warranty: d.warranty } : {}),
        status: d.status,
        codEligible: d.codEligible,
        isFeatured: d.isFeatured,
        isNewArrival: d.isNewArrival,
        isBestSeller: d.isBestSeller,
        ...(d.productTags ? { productTags: d.productTags.map((tag) => ({ tag })) } : {}),
        ...(d.images
          ? {
              images: d.images.map((img, i) => ({
                image: img.image,
                alt: img.alt || d.title,
                isPrimary: img.isPrimary ?? i === 0,
              })),
            }
          : {}),
        ...(d.seoTitle ? { seoTitle: d.seoTitle } : {}),
        ...(d.seoDescription ? { seoDescription: d.seoDescription } : {}),
        basePrice: lowestPrice,
        compareAtPrice: d.compareAtPrice || undefined,
        totalStock: initialTotalStock,
      },
    })

    for (const v of variantsToCreate) {
      const createdVariant = await payload.create({
        collection: 'product-variants',
        user: user as never,
        overrideAccess: false,
        data: {
          title: v.title,
          product: String(product.id),
          sku: v.sku.toUpperCase(),
          ...(v.optionColor ? { optionColor: v.optionColor } : {}),
          ...(v.colorHex ? { colorHex: v.colorHex } : {}),
          ...(v.optionEdition ? { optionEdition: v.optionEdition } : {}),
          price: v.price,
          compareAtPrice: v.compareAtPrice || undefined,
          ...(v.costPrice !== undefined && v.costPrice !== null ? { costPrice: v.costPrice } : {}),
          stock: v.stock,
          reservedStock: 0,
          lowStockThreshold: v.lowStockThreshold ?? 5,
          isActive: true,
        },
      })
      createdVariants.push(createdVariant)
    }
  } catch (err) {
    return apiError(
      'VALIDATION_ERROR',
      err instanceof Error ? err.message : 'Unable to create product (duplicate slug or SKU).',
      400,
    )
  }

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'product.create',
    entityType: 'products',
    entityId: String(product.id),
    summary: `Created product "${d.title}" (${createdVariants.map((v) => v.sku).join(', ')})`,
    after: { title: d.title, price: lowestPrice, stock: initialTotalStock },
  })

  return apiOk({ product, variant: createdVariants[0], variants: createdVariants }, null, 201)
}
