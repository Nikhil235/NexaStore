import { getPayloadClient } from '@/lib/payload'
import { assertSafeTestDatabaseUri } from '../helpers/db-guard'
import {
  QA_TEST_PASSWORD,
  TEST_ADDRESSES,
  TEST_BRANDS,
  TEST_CATEGORIES,
  TEST_COLLECTIONS,
  TEST_COUPONS,
  TEST_POLICY_PAGES,
  TEST_PRODUCTS,
  TEST_USERS,
} from './data'

// Valid 1x1 dark bronze PNG binary (self-contained, offline-safe)
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADklEQVR42mNgYmBgYAAAAUUAAf0T65cAAAAASUVORK5CYII='

async function findByUniqueField(
  collection: string,
  field: string,
  value: string,
): Promise<Record<string, unknown> | null> {
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: collection as never,
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { [field]: { equals: value } } as never,
  })
  return (res.docs[0] as unknown as Record<string, unknown> | undefined) ?? null
}

async function ensureSampleMedia(): Promise<string> {
  const payload = await getPayloadClient()
  const existing = await findByUniqueField('media', 'alt', 'QA Product Sample Image')
  if (existing?.id) return String(existing.id)

  const buffer = Buffer.from(SAMPLE_PNG_BASE64, 'base64')
  const created = (await payload.create({
    collection: 'media',
    overrideAccess: true,
    data: {
      alt: 'QA Product Sample Image',
    },
    file: {
      data: buffer,
      mimetype: 'image/png',
      name: 'qa-sample.png',
      size: buffer.length,
    },
  })) as unknown as { id: string }
  return String(created.id)
}

export async function seedTestDatabase() {
  assertSafeTestDatabaseUri(process.env.DATABASE_URI)
  const payload = await getPayloadClient()

  // 1. StoreSettings & HomeContent globals
  await payload.updateGlobal({
    slug: 'store-settings',
    overrideAccess: true,
    data: {
      storeName: 'NexaStore',
      tagline: 'Audio, desk, and charging gear built to last.',
      supportEmail: 'concierge@nexastore.in',
      supportPhone: '+91 80 4120 8890',
      warehouseCity: 'Bengaluru',
      warehouseState: 'Karnataka',
      storeGstin: '29AABCN4821K1Z5',
      warehouseAddress: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
      currency: 'INR',
      currencySymbol: '₹',
      defaultGstRate: 18,
      freeShippingThreshold: 2999,
      standardShippingFee: 149,
      expressShippingFee: 349,
      standardEtaDays: '4–6 business days',
      expressEtaDays: '1–2 business days',
      codEnabled: true,
      codFee: 79,
      codMinOrder: 499,
      codMaxOrder: 25000,
      reservationTtlMinutes: 15,
      allowGuestCheckout: true,
      restoreInventoryOnRefund: true,
    },
  })

  await payload.updateGlobal({
    slug: 'home-content',
    overrideAccess: true,
    data: {
      announcementBarText: 'Free insured shipping over ₹2,999 · GST tax invoices · 14-day returns',
      heroEyebrow: 'Bengaluru Hardware Store',
      heroHeadline: 'Audio, desk, and charging gear built to last.',
      heroSubheadline:
        'Beryllium ANC headphones, CNC 6063 aluminum keyboards, and BIS-certified 140W GaN adapters stocked in Bengaluru.',
      heroCtaLabel: 'Shop All Products',
      heroCtaHref: '/products',
      testimonials: [],
      faqs: [
        {
          category: 'Payments & GST',
          question: 'Are GST tax invoices included?',
          answer: 'Yes, every order includes an automated CGST/SGST or IGST tax invoice.',
        },
        {
          category: 'Returns & Warranty',
          question: 'What is the return policy?',
          answer: '14-day return window across India with doorstep pickup.',
        },
      ],
    },
  })

  // 2. Sample Media
  const mediaId = await ensureSampleMedia()

  // 3. Users (all 6 QA accounts)
  const userIds: Record<string, string> = {}
  for (const fixture of Object.values(TEST_USERS)) {
    const existing = await findByUniqueField('users', 'email', fixture.email)
    const addressList =
      fixture.key === 'customer'
        ? [TEST_ADDRESSES.bengaluru]
        : fixture.key === 'customer2'
          ? [TEST_ADDRESSES.mumbai]
          : []

    if (existing?.id) {
      await payload.update({
        collection: 'users',
        id: String(existing.id),
        overrideAccess: true,
        data: {
          name: fixture.name,
          phone: fixture.phone,
          role: fixture.role,
          status: 'active',
          emailVerified: true,
          gstin: fixture.gstin ?? '',
          storeCreditBalance: fixture.storeCreditBalance ?? 0,
          referralCode: fixture.referralCode ?? '',
          totpEnabled: false,
          addresses: addressList,
        },
      })
      userIds[fixture.key] = String(existing.id)
    } else {
      const created = (await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          email: fixture.email,
          password: QA_TEST_PASSWORD,
          name: fixture.name,
          phone: fixture.phone,
          role: fixture.role,
          status: 'active',
          emailVerified: true,
          gstin: fixture.gstin ?? '',
          storeCreditBalance: fixture.storeCreditBalance ?? 0,
          referralCode: fixture.referralCode ?? '',
          totpEnabled: false,
          addresses: addressList,
        },
      })) as unknown as { id: string }
      userIds[fixture.key] = String(created.id)
    }
  }

  // 4. Categories
  const categoryIds: Record<string, string> = {}
  for (const cat of TEST_CATEGORIES) {
    const existing = await findByUniqueField('categories', 'slug', cat.slug)
    if (existing?.id) {
      await payload.update({
        collection: 'categories',
        id: String(existing.id),
        overrideAccess: true,
        data: { name: cat.name, slug: cat.slug, description: cat.description, isActive: true, image: mediaId },
      })
      categoryIds[cat.slug] = String(existing.id)
    } else {
      const created = (await payload.create({
        collection: 'categories',
        overrideAccess: true,
        data: { name: cat.name, slug: cat.slug, description: cat.description, isActive: true, image: mediaId },
      })) as unknown as { id: string }
      categoryIds[cat.slug] = String(created.id)
    }
  }

  // 5. Brands
  const brandIds: Record<string, string> = {}
  for (const brand of TEST_BRANDS) {
    const existing = await findByUniqueField('brands', 'slug', brand.slug)
    if (existing?.id) {
      brandIds[brand.slug] = String(existing.id)
    } else {
      const created = (await payload.create({
        collection: 'brands',
        overrideAccess: true,
        data: brand,
      })) as unknown as { id: string }
      brandIds[brand.slug] = String(created.id)
    }
  }

  // 6. Collections
  const collectionIds: Record<string, string> = {}
  for (const col of TEST_COLLECTIONS) {
    const existing = await findByUniqueField('collections', 'slug', col.slug)
    if (existing?.id) {
      collectionIds[col.slug] = String(existing.id)
    } else {
      const created = (await payload.create({
        collection: 'collections',
        overrideAccess: true,
        data: { ...col, isActive: true, image: mediaId },
      })) as unknown as { id: string }
      collectionIds[col.slug] = String(created.id)
    }
  }

  // 7. Products & Variants
  const productIds: Record<string, string> = {}
  const variantIds: Record<string, string> = {}
  for (const prod of TEST_PRODUCTS) {
    const prodData = {
      title: prod.title,
      slug: prod.slug,
      status: 'active' as const,
      category: categoryIds[prod.categorySlug],
      brand: brandIds[prod.brandSlug],
      collections: prod.collectionSlugs.map((s) => collectionIds[s]),
      shortDescription: prod.shortDescription,
      description: prod.description,
      hsnCode: prod.hsnCode,
      gstRate: prod.gstRate,
      codEligible: prod.codEligible,
      isFeatured: prod.isFeatured,
      isBestSeller: prod.isBestSeller,
      isNewArrival: prod.isNewArrival,
      warranty: '1 Year NexaStore India Doorstep Warranty',
      returnWindowDays: prod.returnWindowDays,
      specs: prod.specs.map((s) => ({ ...s })),
      images: [{ image: mediaId, alt: prod.title, isPrimary: true }],
    }

    let prodId: string
    const existingProd = await findByUniqueField('products', 'slug', prod.slug)
    if (existingProd?.id) {
      prodId = String(existingProd.id)
      await payload.update({
        collection: 'products',
        id: prodId,
        overrideAccess: true,
        data: prodData,
      })
    } else {
      const createdProd = (await payload.create({
        collection: 'products',
        overrideAccess: true,
        data: prodData,
      })) as unknown as { id: string }
      prodId = String(createdProd.id)
    }
    productIds[prod.slug] = prodId

    for (const v of prod.variants) {
      const existingVar = await findByUniqueField('product-variants', 'sku', v.sku)
      const varData = {
        ...v,
        product: prodId,
        reservedStock: 0,
        lowStockThreshold: 2,
        image: mediaId,
        isActive: true,
      }
      if (existingVar?.id) {
        const vId = String(existingVar.id)
        await payload.update({
          collection: 'product-variants',
          id: vId,
          overrideAccess: true,
          data: varData,
        })
        variantIds[v.sku] = vId
      } else {
        const createdVar = (await payload.create({
          collection: 'product-variants',
          overrideAccess: true,
          data: varData,
        })) as unknown as { id: string }
        variantIds[v.sku] = String(createdVar.id)
      }
    }
  }

  // 8. Coupons
  for (const c of TEST_COUPONS) {
    const existingCoupon = await findByUniqueField('coupons', 'code', c.code)
    const couponData: Record<string, unknown> = {
      code: c.code,
      description: c.description,
      type: c.type,
      value: c.value,
      minOrderAmount: c.minOrderAmount,
      usedCount: 'usedCount' in c ? c.usedCount : 0,
      isActive: c.isActive,
      ...('maxDiscountAmount' in c ? { maxDiscountAmount: c.maxDiscountAmount } : {}),
      ...('maxUses' in c ? { maxUses: c.maxUses } : {}),
      ...('expiresAt' in c ? { expiresAt: c.expiresAt } : {}),
      ...('productSlug' in c ? { applicableProducts: [productIds[c.productSlug]] } : {}),
      ...('categorySlug' in c ? { applicableCategories: [categoryIds[c.categorySlug]] } : {}),
    }

    if (existingCoupon?.id) {
      await payload.update({
        collection: 'coupons',
        id: String(existingCoupon.id),
        overrideAccess: true,
        data: couponData as never,
      })
    } else {
      await payload.create({
        collection: 'coupons',
        overrideAccess: true,
        data: couponData as never,
      })
    }
  }

  // 9. Published Pages (About & Policies)
  for (const pg of TEST_POLICY_PAGES) {
    const existingPage = await findByUniqueField('pages', 'slug', pg.slug)
    const pageData = {
      title: pg.title,
      slug: pg.slug,
      pageType: pg.slug === 'about' ? 'informational' : 'policy',
      summary: pg.body,
      _status: 'published' as const,
      sections: [
        {
          heading: pg.title,
          body: pg.body,
        },
      ],
    }
    if (existingPage?.id) {
      await payload.update({
        collection: 'pages',
        id: String(existingPage.id),
        overrideAccess: true,
        data: pageData as never,
      })
    } else {
      await payload.create({
        collection: 'pages',
        overrideAccess: true,
        data: pageData as never,
      })
    }
  }

  return { userIds, categoryIds, brandIds, collectionIds, productIds, variantIds, mediaId }
}
