import { createClient, type Client } from '@libsql/client'
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

type PayloadInstance = Awaited<ReturnType<(typeof import('payload'))['getPayload']>>

interface MigrationCounts {
  collection: string
  migrated: number
  skipped: number
  errors: number
}

function parseBool(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true'
}

function parseNum(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

async function safeTableRows(
  sqlite: Client,
  table: string,
  orderBy = 'created_at ASC',
): Promise<Array<Record<string, unknown>>> {
  try {
    const res = await sqlite.execute(`SELECT * FROM "${table}" ORDER BY ${orderBy}`)
    return res.rows as unknown as Array<Record<string, unknown>>
  } catch {
    return []
  }
}

async function existsInPg(
  payload: PayloadInstance,
  collection: string,
  whereField: string,
  value: string,
): Promise<string | null> {
  if (!value) return null
  const found = await payload.find({
    collection: collection as never,
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { [whereField]: { equals: value } } as never,
  })
  const first = found.docs[0] as { id?: string } | undefined
  return first?.id ? String(first.id) : null
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const sourceArg = args.find((a) => a.startsWith('--source='))
  const sourceFile = sourceArg ? sourceArg.slice('--source='.length) : './data/nexastore.db'
  const resolvedSource = path.resolve(process.cwd(), sourceFile)

  if (!fs.existsSync(resolvedSource)) {
    console.error(`[migrate] Source SQLite file not found: ${resolvedSource}`)
    process.exit(1)
  }

  const dbUri =
    [
      process.env.POSTGRES_URL_NON_POOLING,
      process.env.DATABASE_URI,
      process.env.POSTGRES_URL,
      process.env.DATABASE_URL,
    ]
      .map((v) => v?.trim() || '')
      .find((v) => /^postgres(ql)?:\/\//i.test(v)) || ''
  if (!dryRun && !/^postgres(ql)?:\/\//i.test(dbUri)) {
    console.error(
      '[migrate] ERROR: DATABASE_URI must point to PostgreSQL (postgresql://...) unless --dry-run is passed.',
    )
    process.exit(1)
  }

  const sqlite = createClient({ url: `file:${resolvedSource}` })

  const [
    mediaRows,
    brandsRows,
    categoriesRows,
    collectionsRows,
    productsRows,
    variantsRows,
    couponsRows,
    giftCardsRows,
    pagesRows,
    usersRows,
    reviewsRows,
    qaRows,
    alertsRows,
    ordersRows,
    paymentsRows,
    newsletterRows,
    inquiriesRows,
  ] = await Promise.all([
    safeTableRows(sqlite, 'media'),
    safeTableRows(sqlite, 'brands'),
    safeTableRows(sqlite, 'categories'),
    safeTableRows(sqlite, 'collections'),
    safeTableRows(sqlite, 'products'),
    safeTableRows(sqlite, 'product_variants'),
    safeTableRows(sqlite, 'coupons'),
    safeTableRows(sqlite, 'gift_cards'),
    safeTableRows(sqlite, 'pages'),
    safeTableRows(sqlite, 'users'),
    safeTableRows(sqlite, 'reviews'),
    safeTableRows(sqlite, 'product_questions'),
    safeTableRows(sqlite, 'stock_alerts'),
    safeTableRows(sqlite, 'orders'),
    safeTableRows(sqlite, 'payments'),
    safeTableRows(sqlite, 'newsletter_subscribers'),
    safeTableRows(sqlite, 'contact_inquiries'),
  ])

  if (dryRun) {
    console.log(`[migrate] DRY RUN — inspecting SQLite source: ${resolvedSource}`)
    console.table([
      { table: 'media', rows: mediaRows.length },
      { table: 'brands', rows: brandsRows.length },
      { table: 'categories', rows: categoriesRows.length },
      { table: 'collections', rows: collectionsRows.length },
      { table: 'products', rows: productsRows.length },
      { table: 'product_variants', rows: variantsRows.length },
      { table: 'coupons', rows: couponsRows.length },
      { table: 'gift_cards', rows: giftCardsRows.length },
      { table: 'pages', rows: pagesRows.length },
      { table: 'users', rows: usersRows.length },
      { table: 'orders', rows: ordersRows.length },
      { table: 'payments', rows: paymentsRows.length },
      { table: 'reviews', rows: reviewsRows.length },
      { table: 'product_questions', rows: qaRows.length },
      { table: 'stock_alerts', rows: alertsRows.length },
      { table: 'newsletter_subscribers', rows: newsletterRows.length },
      { table: 'contact_inquiries', rows: inquiriesRows.length },
    ])
    process.exit(0)
  }

  console.log('[migrate] Connecting to PostgreSQL...')
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('@payload-config'),
  ])
  const payload = await getPayload({ config: await config })
  console.log('[migrate] Connected. Mapping & migrating collections...')

  const summary: MigrationCounts[] = []
  const mediaIdMap = new Map<string, string>()
  const brandIdMap = new Map<string, string>()
  const categoryIdMap = new Map<string, string>()
  const collectionIdMap = new Map<string, string>()
  const productIdMap = new Map<string, string>()
  const variantIdMap = new Map<string, string>()
  const userIdMap = new Map<string, string>()
  const orderIdMap = new Map<string, string>()

  const track = (collection: string) => {
    const stat: MigrationCounts = { collection, migrated: 0, skipped: 0, errors: 0 }
    summary.push(stat)
    return stat
  }

  // 1. Media (reads files from local ./media and uploads via Payload / Cloudinary adapter)
  const mediaStat = track('media')
  const mediaDir = path.resolve(process.cwd(), 'media')
  for (const row of mediaRows) {
    const oldId = String(row.id)
    const filename = String(row.filename ?? '')
    const alt = String(row.alt ?? 'NexaStore image')
    try {
      const existingId =
        (await existsInPg(payload, 'media', 'filename', filename)) ||
        (await existsInPg(payload, 'media', 'alt', alt))
      if (existingId) {
        mediaIdMap.set(oldId, existingId)
        mediaStat.skipped += 1
        continue
      }
      const diskPath = path.join(mediaDir, filename)
      if (!filename || !fs.existsSync(diskPath)) {
        mediaStat.errors += 1
        console.warn(`[migrate] Missing local media file: ${diskPath}`)
        continue
      }
      const buffer = fs.readFileSync(diskPath)
      const created = await payload.create({
        collection: 'media',
        overrideAccess: true,
        data: { alt },
        file: {
          data: buffer,
          mimetype: String(row.mime_type || 'image/jpeg'),
          name: filename,
          size: buffer.byteLength,
        },
      })
      mediaIdMap.set(oldId, String(created.id))
      mediaStat.migrated += 1
    } catch (err) {
      mediaStat.errors += 1
      console.error(`[migrate] media (${filename}) failed:`, err)
    }
  }

  // 2. Brands
  const brandStat = track('brands')
  for (const row of brandsRows) {
    const oldId = String(row.id)
    const slug = String(row.slug ?? '')
    try {
      const existingId = await existsInPg(payload, 'brands', 'slug', slug)
      if (existingId) {
        brandIdMap.set(oldId, existingId)
        brandStat.skipped += 1
        continue
      }
      const created = await payload.create({
        collection: 'brands',
        overrideAccess: true,
        data: {
          name: String(row.name ?? slug),
          slug,
          description: String(row.description ?? ''),
        },
      })
      brandIdMap.set(oldId, String(created.id))
      brandStat.migrated += 1
    } catch {
      brandStat.errors += 1
    }
  }

  // 3. Categories
  const catStat = track('categories')
  for (const row of categoriesRows) {
    const oldId = String(row.id)
    const slug = String(row.slug ?? '')
    try {
      const existingId = await existsInPg(payload, 'categories', 'slug', slug)
      if (existingId) {
        categoryIdMap.set(oldId, existingId)
        catStat.skipped += 1
        continue
      }
      const imageId = row.image_id ? mediaIdMap.get(String(row.image_id)) : undefined
      const created = await payload.create({
        collection: 'categories',
        overrideAccess: true,
        data: {
          name: String(row.name ?? slug),
          slug,
          description: String(row.description ?? ''),
          ...(imageId ? { image: imageId } : {}),
          seoTitle: typeof row.seo_title === 'string' ? row.seo_title : undefined,
          seoDescription: typeof row.seo_description === 'string' ? row.seo_description : undefined,
        },
      })
      categoryIdMap.set(oldId, String(created.id))
      catStat.migrated += 1
    } catch {
      catStat.errors += 1
    }
  }

  // 4. Collections
  const colStat = track('collections')
  for (const row of collectionsRows) {
    const oldId = String(row.id)
    const slug = String(row.slug ?? '')
    try {
      const existingId = await existsInPg(payload, 'collections', 'slug', slug)
      if (existingId) {
        collectionIdMap.set(oldId, existingId)
        colStat.skipped += 1
        continue
      }
      const imageId = row.image_id ? mediaIdMap.get(String(row.image_id)) : undefined
      const created = await payload.create({
        collection: 'collections',
        overrideAccess: true,
        data: {
          name: String(row.name ?? slug),
          slug,
          tagline: String(row.tagline ?? ''),
          description: String(row.description ?? ''),
          isFeatured: parseBool(row.is_featured),
          ...(imageId ? { image: imageId } : {}),
          seoTitle: typeof row.seo_title === 'string' ? row.seo_title : undefined,
          seoDescription: typeof row.seo_description === 'string' ? row.seo_description : undefined,
        },
      })
      collectionIdMap.set(oldId, String(created.id))
      colStat.migrated += 1
    } catch {
      colStat.errors += 1
    }
  }

  // 5. Products (with images, rels, specs)
  const prodStat = track('products')
  const prodImagesRows = await safeTableRows(sqlite, 'products_images', '_order ASC')
  const prodSpecsRows = await safeTableRows(sqlite, 'products_specs', '_order ASC')
  const prodRelsRows = await safeTableRows(sqlite, 'products_rels', '`order` ASC')
  for (const row of productsRows) {
    const oldId = String(row.id)
    const slug = String(row.slug ?? '')
    try {
      const existingId = await existsInPg(payload, 'products', 'slug', slug)
      if (existingId) {
        productIdMap.set(oldId, existingId)
        prodStat.skipped += 1
        continue
      }
      const imgs = prodImagesRows
        .filter((i) => String(i._parent_id) === oldId)
        .map((i) => {
          const mid = mediaIdMap.get(String(i.image_id ?? ''))
          return mid ? { image: mid, isPrimary: parseBool(i.is_primary) } : null
        })
        .filter((x): x is { image: string; isPrimary: boolean } => Boolean(x))
      const specs = prodSpecsRows
        .filter((s) => String(s._parent_id) === oldId)
        .map((s) => ({ label: String(s.label ?? ''), value: String(s.value ?? '') }))
      const colIds = prodRelsRows
        .filter((r) => String(r.parent_id) === oldId && r.collections_id)
        .map((r) => collectionIdMap.get(String(r.collections_id)))
        .filter((id): id is string => Boolean(id))

      const pgCategoryId = categoryIdMap.get(String(row.category_id ?? ''))
      if (!pgCategoryId) {
        prodStat.errors += 1
        continue
      }

      const created = await payload.create({
        collection: 'products',
        overrideAccess: true,
        context: { skipProductSync: true },
        data: {
          title: String(row.title ?? slug),
          slug,
          shortDescription: String(row.short_description ?? ''),
          description: String(row.description ?? ''),
          status: (row.status as 'active' | 'draft' | 'archived') || 'active',
          category: pgCategoryId,
          ...(row.brand_id && brandIdMap.has(String(row.brand_id))
            ? { brand: brandIdMap.get(String(row.brand_id)) }
            : {}),
          ...(colIds.length > 0 ? { collections: colIds } : {}),
          basePrice: parseNum(row.base_price),
          compareAtPrice:
            row.compare_at_price != null ? parseNum(row.compare_at_price) : undefined,
          hsnCode: String(row.hsn_code ?? '8518'),
          gstRate: String(parseNum(row.gst_rate, 18)) as '0' | '5' | '12' | '18' | '28',
          codEligible: row.cod_eligible === undefined ? true : parseBool(row.cod_eligible),
          isFeatured: parseBool(row.is_featured),
          isNewArrival: parseBool(row.is_new_arrival),
          isBestSeller: parseBool(row.is_best_seller),
          warranty: typeof row.warranty === 'string' && row.warranty ? row.warranty : undefined,
          returnWindowDays: parseNum(row.return_window_days, 14),
          totalStock: parseNum(row.total_stock, 0),
          averageRating: parseNum(row.average_rating, 0),
          reviewCount: parseNum(row.review_count, 0),
          images: imgs,
          specs,
          legalMetrology: {
            netQuantity: String(row.legal_metrology_net_quantity ?? '1 Unit'),
            countryOfOrigin: String(row.legal_metrology_country_of_origin ?? 'India'),
            manufacturerName: String(
              row.legal_metrology_manufacturer_name ?? 'NexaStore Studio Devices Pvt Ltd',
            ),
            manufacturerAddress: String(
              row.legal_metrology_manufacturer_address ?? '100 Feet Road, Indiranagar, Bengaluru 560038',
            ),
            customerCare: String(
              row.legal_metrology_customer_care ?? 'concierge@nexastore.in · +91 80 4120 8890',
            ),
          },
        },
      })
      productIdMap.set(oldId, String(created.id))
      prodStat.migrated += 1
    } catch (err) {
      prodStat.errors += 1
      console.error(`[migrate] product (${slug}) failed:`, err)
    }
  }

  // 6. Product Variants
  const varStat = track('product-variants')
  for (const row of variantsRows) {
    const oldId = String(row.id)
    const sku = String(row.sku ?? '')
    const pgProductId = productIdMap.get(String(row.product_id ?? ''))
    if (!pgProductId || !sku) {
      varStat.errors += 1
      continue
    }
    try {
      const existingId = await existsInPg(payload, 'product-variants', 'sku', sku)
      if (existingId) {
        variantIdMap.set(oldId, existingId)
        varStat.skipped += 1
        continue
      }
      const imgId = row.image_id ? mediaIdMap.get(String(row.image_id)) : undefined
      const created = await payload.create({
        collection: 'product-variants',
        overrideAccess: true,
        data: {
          product: pgProductId,
          title: String(row.title ?? sku),
          sku,
          optionColor: typeof row.option_color === 'string' ? row.option_color : undefined,
          optionEdition: typeof row.option_edition === 'string' ? row.option_edition : 'Standard',
          price: parseNum(row.price),
          compareAtPrice:
            row.compare_at_price != null ? parseNum(row.compare_at_price) : undefined,
          stock: parseNum(row.stock, 0),
          reservedStock: parseNum(row.reserved_stock, 0),
          lowStockThreshold: parseNum(row.low_stock_threshold, 5),
          weightGrams: parseNum(row.weight_grams, 350),
          isActive: row.is_active === undefined ? true : parseBool(row.is_active),
          ...(imgId ? { image: imgId } : {}),
        },
      })
      variantIdMap.set(oldId, String(created.id))
      varStat.migrated += 1
    } catch {
      varStat.errors += 1
    }
  }

  // 7. Coupons & Gift Cards & Pages
  const couponStat = track('coupons')
  for (const row of couponsRows) {
    const code = String(row.code ?? '').toUpperCase()
    try {
      if (await existsInPg(payload, 'coupons', 'code', code)) {
        couponStat.skipped += 1
        continue
      }
      await payload.create({
        collection: 'coupons',
        overrideAccess: true,
        data: {
          code,
          description: String(row.description ?? ''),
          type: (row.type as 'percentage' | 'fixed') || 'percentage',
          value: parseNum(row.value),
          maxDiscountAmount:
            row.max_discount_amount != null ? parseNum(row.max_discount_amount) : undefined,
          minOrderAmount: parseNum(row.min_order_amount, 0),
          maxUses: row.max_uses != null ? parseNum(row.max_uses) : undefined,
          usedCount: parseNum(row.used_count, 0),
          isActive: row.is_active === undefined ? true : parseBool(row.is_active),
        },
      })
      couponStat.migrated += 1
    } catch {
      couponStat.errors += 1
    }
  }

  const gcStat = track('gift-cards')
  for (const row of giftCardsRows) {
    const code = String(row.code ?? '').toUpperCase()
    try {
      if (await existsInPg(payload, 'gift-cards', 'code', code)) {
        gcStat.skipped += 1
        continue
      }
      await payload.create({
        collection: 'gift-cards',
        overrideAccess: true,
        data: {
          code,
          initialBalance: parseNum(row.initial_balance),
          currentBalance: parseNum(row.current_balance),
          recipientEmail:
            typeof row.recipient_email === 'string' ? row.recipient_email : undefined,
          isActive: row.is_active === undefined ? true : parseBool(row.is_active),
        },
      })
      gcStat.migrated += 1
    } catch {
      gcStat.errors += 1
    }
  }

  const pageStat = track('pages')
  const pageSectionsRows = await safeTableRows(sqlite, 'pages_sections', '_order ASC')
  for (const row of pagesRows) {
    const oldId = String(row.id)
    const slug = String(row.slug ?? '')
    try {
      if (await existsInPg(payload, 'pages', 'slug', slug)) {
        pageStat.skipped += 1
        continue
      }
      const sections = pageSectionsRows
        .filter((s) => String(s._parent_id) === oldId)
        .map((s) => ({ heading: String(s.heading ?? ''), body: String(s.body ?? '') }))
      await payload.create({
        collection: 'pages',
        overrideAccess: true,
        data: {
          title: String(row.title ?? slug),
          slug,
          pageType: (row.page_type as 'policy' | 'informational') || 'policy',
          summary: String(row.summary ?? ''),
          lastUpdatedLabel: String(row.last_updated_label ?? 'April 2026'),
          sections,
        },
      })
      pageStat.migrated += 1
    } catch {
      pageStat.errors += 1
    }
  }

  // 8. Users (note: auth passwords cannot be copied cleanly from SQLite hash if salted differently, so existing accounts get temporary random password reset capability)
  const userStat = track('users')
  const userAddressRows = await safeTableRows(sqlite, 'users_addresses', '_order ASC')
  for (const row of usersRows) {
    const oldId = String(row.id)
    const email = String(row.email ?? '').toLowerCase()
    try {
      const existingId = await existsInPg(payload, 'users', 'email', email)
      if (existingId) {
        userIdMap.set(oldId, existingId)
        userStat.skipped += 1
        continue
      }
      const addresses = userAddressRows
        .filter((a) => String(a._parent_id) === oldId)
        .map((a) => ({
          label: String(a.label ?? 'Home'),
          fullName: String(a.full_name ?? ''),
          phone: String(a.phone ?? ''),
          line1: String(a.line1 ?? ''),
          line2: typeof a.line2 === 'string' ? a.line2 : undefined,
          landmark: typeof a.landmark === 'string' ? a.landmark : undefined,
          city: String(a.city ?? ''),
          state: String(a.state ?? ''),
          pincode: String(a.pincode ?? ''),
          country: String(a.country ?? 'India'),
          isDefaultShipping: parseBool(a.is_default_shipping),
          isDefaultBilling: parseBool(a.is_default_billing),
        }))
      const tempPw = `NexaMigrate!${Math.random().toString(36).slice(2, 10)}A1`
      const created = await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          name: String(row.name ?? 'Customer'),
          email,
          password: tempPw,
          phone: typeof row.phone === 'string' ? row.phone : undefined,
          role: (row.role as 'customer' | 'admin' | 'super_admin' | 'inventory_manager' | 'support_agent') || 'customer',
          status: (row.status as 'active' | 'blocked') || 'active',
          emailVerified: parseBool(row.email_verified),
          gstin: typeof row.gstin === 'string' ? row.gstin : undefined,
          storeCreditBalance: parseNum(row.store_credit_balance, 0),
          referralCode: typeof row.referral_code === 'string' ? row.referral_code : undefined,
          referredBy: typeof row.referred_by === 'string' ? row.referred_by : undefined,
          rtoCount: parseNum(row.rto_count, 0),
          addresses,
        },
      })
      userIdMap.set(oldId, String(created.id))
      userStat.migrated += 1
    } catch {
      userStat.errors += 1
    }
  }

  // 9. Orders & Payments
  const orderStat = track('orders')
  const orderItemsRows = await safeTableRows(sqlite, 'orders_items', '_order ASC')
  for (const row of ordersRows) {
    const oldId = String(row.id)
    const orderNumber = String(row.order_number ?? '')
    try {
      const existingId = await existsInPg(payload, 'orders', 'orderNumber', orderNumber)
      if (existingId) {
        orderIdMap.set(oldId, existingId)
        orderStat.skipped += 1
        continue
      }
      const items = orderItemsRows
        .filter((i) => String(i._parent_id) === oldId)
        .map((i) => ({
          ...(i.product_id && productIdMap.has(String(i.product_id))
            ? { product: productIdMap.get(String(i.product_id)) }
            : {}),
          ...(i.variant_id && variantIdMap.has(String(i.variant_id))
            ? { variant: variantIdMap.get(String(i.variant_id)) }
            : {}),
          titleSnapshot: String(i.title_snapshot ?? ''),
          variantTitleSnapshot: String(i.variant_title_snapshot ?? ''),
          sku: String(i.sku ?? ''),
          hsnCode: String(i.hsn_code ?? '8518'),
          gstRate: parseNum(i.gst_rate, 18),
          quantity: Math.max(1, parseNum(i.quantity, 1)),
          unitPriceSnapshot: parseNum(i.unit_price_snapshot),
          discountAmount: parseNum(i.discount_amount, 0),
          cgstAmount: parseNum(i.cgst_amount, 0),
          sgstAmount: parseNum(i.sgst_amount, 0),
          igstAmount: parseNum(i.igst_amount, 0),
          taxAmount: parseNum(i.tax_amount, 0),
          lineTotal: parseNum(i.line_total),
        }))
      const pgUserId = row.user_id ? userIdMap.get(String(row.user_id)) : undefined
      const created = await payload.create({
        collection: 'orders',
        overrideAccess: true,
        data: {
          orderNumber,
          invoiceNumber: String(row.invoice_number ?? ''),
          idempotencyKey:
            typeof row.idempotency_key === 'string' && row.idempotency_key
              ? row.idempotency_key
              : `migrated_${orderNumber}`,
          ...(pgUserId ? { user: pgUserId } : {}),
          email: String(row.email ?? ''),
          phone: String(row.phone ?? ''),
          buyerGstin: typeof row.buyer_gstin === 'string' ? row.buyer_gstin : undefined,
          codOtpVerified: parseBool(row.cod_otp_verified),
          storeCreditApplied: parseNum(row.store_credit_applied, 0),
          giftCardCode: typeof row.gift_card_code === 'string' ? row.gift_card_code : undefined,
          giftCardApplied: parseNum(row.gift_card_applied, 0),
          creditNoteNumber:
            typeof row.credit_note_number === 'string' ? row.credit_note_number : undefined,
          creditsRestored: parseBool(row.credits_restored),
          status: (row.status as never) || 'pending_payment',
          paymentStatus: (row.payment_status as never) || 'pending',
          fulfillmentStatus: (row.fulfillment_status as never) || 'unfulfilled',
          paymentMethod: (row.payment_method as never) || 'upi',
          shippingMethod: (row.shipping_method as never) || 'standard',
          currency: String(row.currency ?? 'INR'),
          subtotal: parseNum(row.subtotal),
          discountTotal: parseNum(row.discount_total, 0),
          couponCode: typeof row.coupon_code === 'string' ? row.coupon_code : undefined,
          gstType: (row.gst_type as 'intra_state' | 'inter_state') || 'inter_state',
          taxableAmount: parseNum(row.taxable_amount, 0),
          cgstTotal: parseNum(row.cgst_total, 0),
          sgstTotal: parseNum(row.sgst_total, 0),
          igstTotal: parseNum(row.igst_total, 0),
          taxTotal: parseNum(row.tax_total, 0),
          shippingTotal: parseNum(row.shipping_total, 0),
          codFee: parseNum(row.cod_fee, 0),
          grandTotal: parseNum(row.grand_total),
          shippingAddress: {
            fullName: String(row.shipping_address_full_name ?? ''),
            phone: String(row.shipping_address_phone ?? ''),
            line1: String(row.shipping_address_line1 ?? ''),
            line2: typeof row.shipping_address_line2 === 'string' ? row.shipping_address_line2 : undefined,
            landmark: typeof row.shipping_address_landmark === 'string' ? row.shipping_address_landmark : undefined,
            city: String(row.shipping_address_city ?? ''),
            state: String(row.shipping_address_state ?? ''),
            pincode: String(row.shipping_address_pincode ?? ''),
            country: String(row.shipping_address_country ?? 'India'),
          },
          billingAddress: {
            fullName: String(row.billing_address_full_name ?? ''),
            phone: String(row.billing_address_phone ?? ''),
            line1: String(row.billing_address_line1 ?? ''),
            line2: typeof row.billing_address_line2 === 'string' ? row.billing_address_line2 : undefined,
            landmark: typeof row.billing_address_landmark === 'string' ? row.billing_address_landmark : undefined,
            city: String(row.billing_address_city ?? ''),
            state: String(row.billing_address_state ?? ''),
            pincode: String(row.billing_address_pincode ?? ''),
            country: String(row.billing_address_country ?? 'India'),
          },
          items,
          placedAt:
            typeof row.placed_at === 'string' && row.placed_at
              ? row.placed_at
              : new Date().toISOString(),
        } as never,
      })
      orderIdMap.set(oldId, String(created.id))
      orderStat.migrated += 1
    } catch (err) {
      orderStat.errors += 1
      console.error(`[migrate] order (${orderNumber}) failed:`, err)
    }
  }

  const payStat = track('payments')
  for (const row of paymentsRows) {
    const pgOrderId = orderIdMap.get(String(row.order_id ?? ''))
    const intentId = String(row.provider_payment_intent_id ?? '')
    if (!pgOrderId || !intentId) {
      payStat.errors += 1
      continue
    }
    try {
      if (await existsInPg(payload, 'payments', 'providerPaymentIntentId', intentId)) {
        payStat.skipped += 1
        continue
      }
      await payload.create({
        collection: 'payments',
        overrideAccess: true,
        data: {
          order: pgOrderId,
          provider: (row.provider as never) || 'demo_gateway',
          method: (row.method as never) || 'upi',
          providerPaymentIntentId: intentId,
          gatewayOrderId: typeof row.gateway_order_id === 'string' ? row.gateway_order_id : undefined,
          gatewayPaymentId:
            typeof row.gateway_payment_id === 'string' ? row.gateway_payment_id : undefined,
          amount: parseNum(row.amount),
          refundedAmount: parseNum(row.refunded_amount, 0),
          currency: String(row.currency ?? 'INR'),
          status: (row.status as never) || 'created',
        },
      })
      payStat.migrated += 1
    } catch {
      payStat.errors += 1
    }
  }

  // 10. Reviews & Product Questions
  const revStat = track('reviews')
  for (const row of reviewsRows) {
    const pgProd = productIdMap.get(String(row.product_id ?? ''))
    const pgUser = userIdMap.get(String(row.user_id ?? ''))
    if (!pgProd || !pgUser) {
      revStat.errors += 1
      continue
    }
    try {
      const existing = await payload.find({
        collection: 'reviews',
        overrideAccess: true,
        limit: 1,
        where: {
          and: [
            { product: { equals: pgProd } },
            { authorName: { equals: String(row.author_name ?? '') } },
            { title: { equals: String(row.title ?? '') } },
          ],
        },
      })
      if (existing.docs[0]) {
        revStat.skipped += 1
        continue
      }
      const created = await payload.create({
        collection: 'reviews',
        overrideAccess: true,
        data: {
          product: pgProd,
          user: pgUser,
          authorName: String(row.author_name ?? ''),
          rating: parseNum(row.rating, 5),
          title: String(row.title ?? ''),
          body: String(row.body ?? ''),
          helpfulCount: parseNum(row.helpful_count, 0),
          isVerifiedPurchase: parseBool(row.is_verified_purchase),
          status: (row.status as 'pending' | 'approved' | 'rejected') || 'approved',
        },
      })
      if (row.status && created.status !== row.status) {
        await payload.update({
          collection: 'reviews',
          id: String(created.id),
          overrideAccess: true,
          data: { status: row.status as 'pending' | 'approved' | 'rejected' },
        })
      }
      revStat.migrated += 1
    } catch {
      revStat.errors += 1
    }
  }

  console.log(`[migrate] Checking product-questions (${qaRows.length})...`)
  const qaStat = track('product-questions')
  for (const row of qaRows) {
    const pgProd = productIdMap.get(String(row.product_id ?? ''))
    if (!pgProd) {
      qaStat.errors += 1
      continue
    }
    try {
      const existing = await payload.find({
        collection: 'product-questions',
        overrideAccess: true,
        limit: 1,
        where: {
          and: [
            { product: { equals: pgProd } },
            { question: { equals: String(row.question ?? '') } },
          ],
        },
      })
      if (existing.docs[0]) {
        qaStat.skipped += 1
        continue
      }
      await payload.create({
        collection: 'product-questions',
        overrideAccess: true,
        data: {
          product: pgProd,
          authorName: String(row.author_name ?? 'Customer'),
          authorEmail: typeof row.author_email === 'string' ? row.author_email : undefined,
          question: String(row.question ?? ''),
          answer: typeof row.answer === 'string' ? row.answer : undefined,
          answeredBy: typeof row.answered_by === 'string' ? row.answered_by : undefined,
          status: (row.status as 'pending' | 'published' | 'rejected') || 'pending',
        },
      })
      qaStat.migrated += 1
    } catch {
      qaStat.errors += 1
    }
  }

  // 11. Globals (store-settings, home-content)
  console.log('[migrate] Updating store-settings & home-content globals...')
  const storeSettingsRows = await safeTableRows(sqlite, 'store_settings', 'id ASC')
  if (storeSettingsRows[0]) {
    const s = storeSettingsRows[0]
    await payload.updateGlobal({
      slug: 'store-settings',
      overrideAccess: true,
      data: {
        storeName: String(s.store_name ?? 'NexaStore'),
        tagline: typeof s.tagline === 'string' ? s.tagline : undefined,
        supportEmail: String(s.support_email ?? 'concierge@nexastore.in'),
        supportPhone: String(s.support_phone ?? '+91 80 4120 8890'),
        warehouseCity: String(s.warehouse_city ?? 'Bengaluru'),
        warehouseState: String(s.warehouse_state ?? 'Karnataka'),
        storeGstin: String(s.store_gstin ?? '29AABCN4821K1Z5'),
        warehouseAddress: String(s.warehouse_address ?? ''),
        defaultGstRate: parseNum(s.default_gst_rate, 18),
        freeShippingThreshold: parseNum(s.free_shipping_threshold, 2999),
        standardShippingFee: parseNum(s.standard_shipping_fee, 149),
        expressShippingFee: parseNum(s.express_shipping_fee, 349),
        standardEtaDays: String(s.standard_eta_days ?? '4–6 business days'),
        expressEtaDays: String(s.express_eta_days ?? '1–2 business days'),
        codEnabled: s.cod_enabled === undefined ? true : parseBool(s.cod_enabled),
        codFee: parseNum(s.cod_fee, 79),
        codMinOrder: parseNum(s.cod_min_order, 499),
        codMaxOrder: parseNum(s.cod_max_order, 25000),
        reservationTtlMinutes: parseNum(s.reservation_ttl_minutes, 15),
        allowGuestCheckout: s.allow_guest_checkout === undefined ? true : parseBool(s.allow_guest_checkout),
        restoreInventoryOnRefund:
          s.restore_inventory_on_refund === undefined ? true : parseBool(s.restore_inventory_on_refund),
      },
    })
  }

  const homeRows = await safeTableRows(sqlite, 'home_content', 'id ASC')
  if (homeRows[0]) {
    const h = homeRows[0]
    const homeTestimonialsRows = await safeTableRows(sqlite, 'home_content_testimonials', '_order ASC')
    const homeFaqRows = await safeTableRows(sqlite, 'home_content_faqs', '_order ASC')
    const heroImg = h.hero_image_id ? mediaIdMap.get(String(h.hero_image_id)) : undefined
    const promoImg = h.promo_image_id ? mediaIdMap.get(String(h.promo_image_id)) : undefined
    await payload.updateGlobal({
      slug: 'home-content',
      overrideAccess: true,
      data: {
        announcementBarText: String(h.announcement_bar_text ?? ''),
        heroEyebrow: String(h.hero_eyebrow ?? ''),
        heroHeadline: String(h.hero_headline ?? ''),
        heroSubheadline: String(h.hero_subheadline ?? ''),
        heroCtaLabel: String(h.hero_cta_label ?? 'Explore Collection'),
        heroCtaHref: String(h.hero_cta_href ?? '/products'),
        heroSecondaryCtaLabel: String(h.hero_secondary_cta_label ?? 'Flagship Audio'),
        heroSecondaryCtaHref: String(h.hero_secondary_cta_href ?? '/categories/audio-acoustics'),
        ...(heroImg ? { heroImage: heroImg } : {}),
        promoEyebrow: String(h.promo_eyebrow ?? ''),
        promoTitle: String(h.promo_title ?? ''),
        promoBody: String(h.promo_body ?? ''),
        promoCodeHighlight: String(h.promo_code_highlight ?? 'NEXA10'),
        promoCtaLabel: String(h.promo_cta_label ?? 'Shop Desk Sanctuary'),
        promoCtaHref: String(h.promo_cta_href ?? '/collections/desk-sanctuary'),
        ...(promoImg ? { promoImage: promoImg } : {}),
        testimonials: homeTestimonialsRows.map((t) => ({
          quote: String(t.quote ?? ''),
          author: String(t.author ?? ''),
          city: String(t.city ?? ''),
          role: typeof t.role === 'string' ? t.role : undefined,
          verifiedProduct:
            typeof t.verified_product === 'string' ? t.verified_product : undefined,
        })),
        faqs: homeFaqRows.map((f) => ({
          category:
            (f.category as
              | 'Orders & Delivery'
              | 'Payments & GST'
              | 'Returns & Warranty'
              | 'Cash on Delivery (COD)') || 'Orders & Delivery',
          question: String(f.question ?? ''),
          answer: String(f.answer ?? ''),
        })),
      },
    })
  }

  console.log('\n[migrate] SQLite -> PostgreSQL Summary:')
  console.table(summary)
  console.log(
    '[migrate] NOTE: Migrated customer/admin accounts were assigned randomized temporary passwords. Users can sign in via Forgot Password or re-run `pnpm seed` only on fresh DBs.',
  )

  if (typeof payload.db?.destroy === 'function') {
    await payload.db.destroy()
  }
  process.exit(0)
}

main().catch((err) => {
  console.error('[migrate] Fatal error:', err)
  process.exit(1)
})
