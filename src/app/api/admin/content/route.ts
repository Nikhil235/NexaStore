import { z } from 'zod'
import { apiError, apiOk, formatZodError, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { hasPermission } from '@/lib/commerce/rbac'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from '@/lib/commerce/audit'

const homeContentSchema = z.object({
  announcementBarText: z.string().trim().max(300).optional(),
  heroEyebrow: z.string().trim().max(120).optional(),
  heroHeadline: z.string().trim().min(3).max(200).optional(),
  heroSubheadline: z.string().trim().max(600).optional(),
  heroCtaLabel: z.string().trim().max(60).optional(),
  heroCtaHref: z.string().trim().max(200).optional(),
  heroSecondaryCtaLabel: z.string().trim().max(60).optional(),
  heroSecondaryCtaHref: z.string().trim().max(200).optional(),
  heroImage: z.string().optional().nullable(),
  promoEyebrow: z.string().trim().max(120).optional(),
  promoTitle: z.string().trim().max(200).optional(),
  promoBody: z.string().trim().max(600).optional(),
  promoCodeHighlight: z.string().trim().max(40).optional(),
  promoCtaLabel: z.string().trim().max(60).optional(),
  promoCtaHref: z.string().trim().max(200).optional(),
  promoImage: z.string().optional().nullable(),
  testimonials: z
    .array(
      z.object({
        id: z.string().optional(),
        quote: z.string().trim().min(5).max(800),
        author: z.string().trim().min(2).max(100),
        city: z.string().trim().min(2).max(80),
        role: z.string().trim().max(100).optional(),
        verifiedProduct: z.string().trim().max(120).optional(),
      }),
    )
    .optional(),
  faqs: z
    .array(
      z.object({
        id: z.string().optional(),
        category: z.enum([
          'Orders & Delivery',
          'Payments & GST',
          'Returns & Warranty',
          'Cash on Delivery (COD)',
        ]),
        question: z.string().trim().min(3).max(300),
        answer: z.string().trim().min(5).max(2000),
      }),
    )
    .optional(),
})

const pageInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(2).max(160).optional(),
  pageType: z.enum(['policy', 'informational']).default('policy'),
  summary: z.string().trim().max(600).optional(),
  lastUpdatedLabel: z.string().trim().max(60).optional(),
  _status: z.enum(['draft', 'published']).default('published'),
  sections: z
    .array(
      z.object({
        id: z.string().optional(),
        heading: z.string().trim().min(2).max(200),
        body: z.string().trim().min(5).max(8000),
      }),
    )
    .optional(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'content:manage')) {
    return apiError('FORBIDDEN', 'Content management permissions required.', 403)
  }

  const payload = await getPayloadClient()
  const [homeContent, pagesRes, mediaRes] = await Promise.all([
    payload.findGlobal({ slug: 'home-content', overrideAccess: true, depth: 0 }),
    payload.find({
      collection: 'pages',
      user: user as never,
      overrideAccess: false,
      draft: true,
      sort: '-updatedAt',
      limit: 100,
      depth: 0,
    }),
    payload.find({
      collection: 'media',
      overrideAccess: true,
      sort: '-createdAt',
      limit: 100,
      depth: 0,
    }),
  ])

  return apiOk({
    homeContent,
    pages: pagesRes.docs,
    media: mediaRes.docs,
  })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'content:manage')) {
    return apiError('FORBIDDEN', 'Content management permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = pageInputSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid page data.', 422, formatZodError(validation.error))
  }

  const d = validation.data
  const slug = (d.slug || d.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  const payload = await getPayloadClient()
  const created = await payload.create({
    collection: 'pages',
    user: user as never,
    overrideAccess: false,
    draft: d._status === 'draft',
    data: {
      title: d.title,
      slug,
      pageType: d.pageType,
      ...(d.summary ? { summary: d.summary } : {}),
      ...(d.lastUpdatedLabel ? { lastUpdatedLabel: d.lastUpdatedLabel } : {}),
      _status: d._status,
      ...(d.sections ? { sections: d.sections } : {}),
      ...(d.seoTitle ? { seoTitle: d.seoTitle } : {}),
      ...(d.seoDescription ? { seoDescription: d.seoDescription } : {}),
    },
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'page.create',
    entityType: 'pages',
    entityId: String(created.id),
    summary: `Created page "${d.title}" (/${slug}) [${d._status}]`,
    after: { title: d.title, slug, _status: d._status },
  })

  return apiOk({ page: created }, null, 201)
}

export async function PATCH(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'content:manage')) {
    return apiError('FORBIDDEN', 'Content management permissions required.', 403)
  }

  const parsedBody = await parseJsonBody<{
    target?: 'home-content' | 'page'
    id?: string
    data?: Record<string, unknown>
  }>(request)
  if (!parsedBody.ok) return parsedBody.response

  const { target, id, data } = parsedBody.body
  const payload = await getPayloadClient()

  if (target === 'home-content') {
    const validation = homeContentSchema.safeParse(data ?? {})
    if (!validation.success) {
      return apiError(
        'VALIDATION_ERROR',
        'Invalid home content fields.',
        422,
        formatZodError(validation.error),
      )
    }

    const updated = await payload.updateGlobal({
      slug: 'home-content',
      user: user as never,
      overrideAccess: false,
      data: validation.data as Record<string, unknown>,
    })

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'home-content.update',
      entityType: 'globals',
      entityId: 'home-content',
      summary: 'Updated storefront HomeContent global',
      after: validation.data,
    })

    return apiOk({ homeContent: updated })
  }

  if (target === 'page' && id) {
    const validation = pageInputSchema.partial().safeParse(data ?? {})
    if (!validation.success) {
      return apiError(
        'VALIDATION_ERROR',
        'Invalid page update.',
        422,
        formatZodError(validation.error),
      )
    }

    const before = (await payload.findByID({
      collection: 'pages',
      id,
      user: user as never,
      overrideAccess: false,
      draft: true,
      depth: 0,
    })) as unknown as Record<string, unknown>

    const updated = await payload.update({
      collection: 'pages',
      id,
      user: user as never,
      overrideAccess: false,
      draft: validation.data._status === 'draft',
      data: validation.data as Record<string, unknown>,
    })

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'page.update',
      entityType: 'pages',
      entityId: id,
      summary: `Updated page "${String(before.title ?? id)}"`,
      before: { title: before.title, _status: before._status },
      after: validation.data,
    })

    return apiOk({ page: updated })
  }

  return apiError('INVALID_TARGET', 'Target must be home-content or page with id.', 400)
}

export async function DELETE(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'content:manage')) {
    return apiError('FORBIDDEN', 'Content management permissions required.', 403)
  }

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return apiError('MISSING_ID', 'Page id query param required.', 400)

  const payload = await getPayloadClient()
  await payload.delete({
    collection: 'pages',
    id,
    user: user as never,
    overrideAccess: false,
  })

  await writeAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'page.delete',
    entityType: 'pages',
    entityId: id,
    summary: `Deleted page ${id}`,
  })

  return apiOk({ deleted: true, id })
}
