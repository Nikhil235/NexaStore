import crypto from 'node:crypto'
import { vi } from 'vitest'
import { QA_TEST_PASSWORD, TEST_ADDRESSES, TEST_CATEGORIES, TEST_COUPONS, TEST_PRODUCTS, TEST_USERS, TEST_BRANDS, TEST_COLLECTIONS, TEST_POLICY_PAGES } from '../fixtures/data'
import { convertPositionalParamsToPg } from '@/lib/commerce/sql-client'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = Record<string, any>

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val))
}

function getPathValue(obj: unknown, dotPath: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined
  if (dotPath in (obj as Doc)) return (obj as Doc)[dotPath]
  const parts = dotPath.split('.')
  let cur: unknown = obj
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined
    if (Array.isArray(cur)) {
      return cur.map((item) => getPathValue(item, part)).flat()
    }
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

function matchCondition(doc: Doc, field: string, opObj: unknown): boolean {
  const actual = getPathValue(doc, field)
  const ops = (opObj && typeof opObj === 'object' ? opObj : { equals: opObj }) as Record<string, unknown>

  const compareVal = (a: unknown): unknown => {
    if (a && typeof a === 'object' && 'id' in (a as Doc)) return (a as Doc).id
    return a
  }

  for (const [op, target] of Object.entries(ops)) {
    const values = Array.isArray(actual) ? actual.map(compareVal) : [compareVal(actual)]
    if (op === 'equals') {
      if (!values.some((v) => v === target || String(v ?? '') === String(target ?? ''))) return false
    } else if (op === 'not_equals') {
      if (values.some((v) => v === target || String(v ?? '') === String(target ?? ''))) return false
    } else if (op === 'in') {
      const list = Array.isArray(target) ? target.map(String) : []
      if (!values.some((v) => list.includes(String(v ?? '')))) return false
    } else if (op === 'less_than' || op === 'less_than_equal') {
      const a = values[0]
      const cmp = typeof a === 'number' && typeof target === 'number' ? a - target : String(a ?? '').localeCompare(String(target ?? ''))
      if (op === 'less_than' ? !(cmp < 0) : !(cmp <= 0)) return false
    } else if (op === 'greater_than' || op === 'greater_than_equal') {
      const a = values[0]
      const cmp = typeof a === 'number' && typeof target === 'number' ? a - target : String(a ?? '').localeCompare(String(target ?? ''))
      if (op === 'greater_than' ? !(cmp > 0) : !(cmp >= 0)) return false
    } else if (op === 'contains' || op === 'like') {
      const needle = String(target ?? '').toLowerCase()
      if (!values.some((v) => String(v ?? '').toLowerCase().includes(needle))) return false
    } else if (op === 'exists') {
      const exists = values[0] !== undefined && values[0] !== null && values[0] !== ''
      if (Boolean(target) !== exists) return false
    }
  }
  return true
}

function matchesWhere(doc: Doc, where?: Record<string, unknown>): boolean {
  if (!where || Object.keys(where).length === 0) return true
  for (const [key, val] of Object.entries(where)) {
    if (key === 'and' && Array.isArray(val)) {
      if (!val.every((sub) => matchesWhere(doc, sub as Record<string, unknown>))) return false
    } else if (key === 'or' && Array.isArray(val)) {
      if (!val.some((sub) => matchesWhere(doc, sub as Record<string, unknown>))) return false
    } else {
      if (!matchCondition(doc, key, val)) return false
    }
  }
  return true
}

function hydrateRelations(
  collection: string,
  doc: Doc,
  tables: Map<string, Doc[]>,
  depth: number,
): Doc {
  const copy = deepClone(doc)
  if (depth <= 0) return copy

  const resolve = (col: string, idOrObj: unknown) => {
    if (!idOrObj) return idOrObj
    if (typeof idOrObj === 'object' && 'id' in (idOrObj as Doc)) return idOrObj
    const found = (tables.get(col) ?? []).find((d) => String(d.id) === String(idOrObj))
    return found ? hydrateRelations(col, found, tables, depth - 1) : idOrObj
  }

  if (collection === 'products') {
    copy.category = resolve('categories', copy.category)
    copy.brand = resolve('brands', copy.brand)
    if (Array.isArray(copy.collections)) {
      copy.collections = copy.collections.map((c) => resolve('collections', c))
    }
    if (Array.isArray(copy.images)) {
      copy.images = copy.images.map((img: Record<string, unknown>) => ({
        ...img,
        image: resolve('media', img.image ?? img.media),
        media: resolve('media', img.media ?? img.image),
      }))
    }
  } else if (collection === 'product-variants') {
    copy.product = resolve('products', copy.product)
    copy.image = resolve('media', copy.image)
  } else if (collection === 'orders') {
    copy.user = resolve('users', copy.user)
  } else if (collection === 'carts') {
    copy.user = resolve('users', copy.user)
  } else if (collection === 'payments') {
    copy.order = resolve('orders', copy.order)
  } else if (collection === 'reviews') {
    copy.user = resolve('users', copy.user)
    copy.product = resolve('products', copy.product)
  }
  return copy
}

export type MockPayloadEnv = ReturnType<typeof createMockPayloadEnv>

export function createMockPayloadEnv() {
  const tables = new Map<string, Doc[]>()
  const globals = new Map<string, Record<string, unknown>>()
  const tokens = new Map<string, string>()
  const failureRules = new Map<string, Error>()
  const revalidatedTags: string[] = []
  const revalidatedPaths: string[] = []

  const getTable = (col: string): Doc[] => {
    if (!tables.has(col)) tables.set(col, [])
    return tables.get(col)!
  }

  const checkFail = (key: string) => {
    const err = failureRules.get(key) ?? failureRules.get('*')
    if (err) throw err
  }

  const syncProductRollup = (productId: string) => {
    const prod = getTable('products').find((p) => p.id === productId)
    if (!prod) return
    const vars = getTable('product-variants').filter(
      (v) => String(typeof v.product === 'object' ? (v.product as Doc).id : v.product) === productId && v.isActive !== false,
    )
    if (vars.length > 0) {
      let minPrice = Infinity
      let compareAt: number | null = null
      let avail = 0
      for (const v of vars) {
        const price = Number(v.price ?? 0)
        if (price < minPrice) {
          minPrice = price
          compareAt = v.compareAtPrice ? Number(v.compareAtPrice) : null
        }
        avail += Math.max(0, Number(v.stock ?? 0) - Number(v.reservedStock ?? 0))
      }
      prod.basePrice = minPrice === Infinity ? 0 : minPrice
      prod.compareAtPrice = compareAt
      prod.totalStock = avail
    }
  }

  const sqlPool = {
    async query(pgSql: string, args: unknown[] = []) {
      checkFail('sql')
      const normalized = pgSql.replace(/\s+/g, ' ').trim()

      // Variant atomic reserve: UPDATE product_variants SET reserved_stock = COALESCE(reserved_stock, 0) + $1 ... WHERE id = $3 AND (stock - COALESCE(reserved_stock, 0)) >= $4
      if (normalized.startsWith('UPDATE product_variants SET reserved_stock = COALESCE(reserved_stock, 0) +')) {
        const qty = Number(args[0])
        const updatedAt = String(args[1])
        const variantId = String(args[2])
        const needed = Number(args[3])
        const variant = getTable('product-variants').find((v) => v.id === variantId)
        if (!variant || variant.isActive === false) return { rows: [], rowCount: 0 }
        const avail = Number(variant.stock ?? 0) - Number(variant.reservedStock ?? 0)
        if (avail < needed) return { rows: [], rowCount: 0 }
        variant.reservedStock = Number(variant.reservedStock ?? 0) + qty
        variant.updatedAt = updatedAt
        return { rows: [], rowCount: 1 }
      }

      // Variant commit reserve: stock = GREATEST(0, COALESCE(stock, 0) - $1), reserved_stock = GREATEST(...)
      if (
        normalized.startsWith('UPDATE product_variants SET stock = GREATEST(') &&
        normalized.includes('reserved_stock = GREATEST(')
      ) {
        const qty = Number(args[0])
        const resQty = Number(args[1])
        const updatedAt = String(args[2])
        const variantId = String(args[3])
        const variant = getTable('product-variants').find((v) => v.id === variantId)
        if (!variant) return { rows: [], rowCount: 0 }
        variant.stock = Math.max(0, Number(variant.stock ?? 0) - qty)
        variant.reservedStock = Math.max(0, Number(variant.reservedStock ?? 0) - resQty)
        variant.updatedAt = updatedAt
        return { rows: [], rowCount: 1 }
      }

      // Variant manual adjustment or restock: SET stock = COALESCE(stock, 0) + $1
      if (normalized.startsWith('UPDATE product_variants SET stock = COALESCE(stock, 0) +')) {
        const delta = Number(args[0])
        const updatedAt = String(args[1])
        const variantId = String(args[2])
        const variant = getTable('product-variants').find((v) => v.id === variantId)
        if (!variant) return { rows: [], rowCount: 0 }
        if (normalized.includes('>= COALESCE(reserved_stock, 0)')) {
          const nextStock = Number(variant.stock ?? 0) + delta
          const reserved = Number(variant.reservedStock ?? 0)
          if (nextStock < 0 || nextStock < reserved) {
            return { rows: [], rowCount: 0 }
          }
        }
        variant.stock = Number(variant.stock ?? 0) + delta
        variant.updatedAt = updatedAt
        return { rows: [], rowCount: 1 }
      }

      // Variant release reserve: SET reserved_stock = GREATEST(0, COALESCE(reserved_stock, 0) - $1)
      if (normalized.startsWith('UPDATE product_variants SET reserved_stock = GREATEST(')) {
        const qty = Number(args[0])
        const updatedAt = String(args[1])
        const variantId = String(args[2])
        const variant = getTable('product-variants').find((v) => v.id === variantId)
        if (!variant) return { rows: [], rowCount: 0 }
        variant.reservedStock = Math.max(0, Number(variant.reservedStock ?? 0) - qty)
        variant.updatedAt = updatedAt
        return { rows: [], rowCount: 1 }
      }

      // Claim reservation atomically
      if (normalized.startsWith('UPDATE stock_reservations SET status =')) {
        const nextStatus = String(args[0])
        const updatedAt = String(args[1])
        const resId = String(args[2])
        const row = getTable('stock-reservations').find((r) => r.id === resId && r.status === 'active')
        if (!row) return { rows: [], rowCount: 0 }
        row.status = nextStatus
        row.updatedAt = updatedAt
        return { rows: [], rowCount: 1 }
      }

      // Order payment claim, terminal transition claim, or restore
      if (normalized.startsWith('UPDATE orders SET status =')) {
        if (normalized.includes("status = 'confirmed', payment_status = 'paid'")) {
          const updatedAt = String(args[0])
          const orderId = String(args[1])
          const order = getTable('orders').find(
            (o) =>
              o.id === orderId &&
              o.paymentStatus !== 'paid' &&
              (o.status === 'pending_payment' || o.status === 'payment_failed'),
          )
          if (!order) return { rows: [], rowCount: 0 }
          order.status = 'confirmed'
          order.paymentStatus = 'paid'
          order.updatedAt = updatedAt
          return { rows: [], rowCount: 1 }
        }
        if (normalized.includes("status = 'refunded', payment_status = 'refunded'")) {
          const updatedAt = String(args[0])
          const orderId = String(args[1])
          const order = getTable('orders').find(
            (o) =>
              o.id === orderId && o.paymentStatus !== 'refunded' && o.status !== 'refunded',
          )
          if (!order) return { rows: [], rowCount: 0 }
          order.status = 'refunded'
          order.paymentStatus = 'refunded'
          order.fulfillmentStatus = 'returned'
          order.updatedAt = updatedAt
          return { rows: [], rowCount: 1 }
        }
        if (normalized.includes('SET status = $1, updated_at = $2 WHERE id = $3 AND status = $4')) {
          const nextStatus = String(args[0])
          const updatedAt = String(args[1])
          const orderId = String(args[2])
          const expectedStatus = String(args[3])
          const order = getTable('orders').find(
            (o) => o.id === orderId && o.status === expectedStatus,
          )
          if (!order) return { rows: [], rowCount: 0 }
          order.status = nextStatus
          order.updatedAt = updatedAt
          return { rows: [], rowCount: 1 }
        }
        if (normalized.includes('SET status = $1, payment_status = $2, updated_at = $3 WHERE id = $4')) {
          const order = getTable('orders').find((o) => o.id === String(args[3]))
          if (!order) return { rows: [], rowCount: 0 }
          order.status = String(args[0])
          order.paymentStatus = String(args[1])
          order.updatedAt = String(args[2])
          return { rows: [], rowCount: 1 }
        }
      }

      // Coupon atomic usage increment
      if (normalized.startsWith('UPDATE coupons SET used_count =')) {
        const couponId = String(args[1])
        const coupon = getTable('coupons').find((c) => c.id === couponId)
        if (!coupon) return { rows: [], rowCount: 0 }
        const maxUses = coupon.maxUses ? Number(coupon.maxUses) : null
        const usedCount = Number(coupon.usedCount ?? 0)
        if (maxUses !== null && usedCount >= maxUses) return { rows: [], rowCount: 0 }
        coupon.usedCount = usedCount + 1
        return { rows: [], rowCount: 1 }
      }

      // Analytics queries (SELECT ...) -> simple support
      if (normalized.startsWith('SELECT')) {
        return { rows: [], rowCount: 0 }
      }

      return { rows: [], rowCount: 0 }
    },
  }

  const payload = {
    db: { pool: sqlPool },
    async find({
      collection,
      where,
      limit = 10,
      page = 1,
      sort,
      depth = 1,
    }: {
      collection: string
      where?: Record<string, unknown>
      limit?: number
      page?: number
      sort?: string
      depth?: number
    }) {
      checkFail(`${collection}:find`)
      let list = getTable(collection).filter((d) => matchesWhere(d, where))
      if (sort) {
        const desc = sort.startsWith('-')
        const field = desc ? sort.slice(1) : sort
        list = [...list].sort((a, b) => {
          const av = a[field]
          const bv = b[field]
          const cmp =
            typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av ?? '').localeCompare(String(bv ?? ''))
          return desc ? -cmp : cmp
        })
      }
      const totalDocs = list.length
      const totalPages = Math.max(1, Math.ceil(totalDocs / Math.max(1, limit)))
      const offset = (Math.max(1, page) - 1) * limit
      const sliced = list
        .slice(offset, offset + limit)
        .map((d) => hydrateRelations(collection, d, tables, depth))
      return { docs: sliced, totalDocs, totalPages, page, limit }
    },
    async findByID({
      collection,
      id,
      depth = 1,
    }: {
      collection: string
      id: string
      depth?: number
    }) {
      checkFail(`${collection}:findByID`)
      const doc = getTable(collection).find((d) => String(d.id) === String(id))
      if (!doc) throw new Error(`Not Found: ${collection}#${id}`)
      return hydrateRelations(collection, doc, tables, depth)
    },
    async count({ collection, where }: { collection: string; where?: Record<string, unknown> }) {
      checkFail(`${collection}:count`)
      const totalDocs = getTable(collection).filter((d) => matchesWhere(d, where)).length
      return { totalDocs }
    },
    async create({
      collection,
      data,
      depth = 1,
    }: {
      collection: string
      data: Record<string, unknown>
      depth?: number
    }) {
      checkFail(`${collection}:create`)
      const arr = getTable(collection)
      if (collection === 'webhook-events' && data.eventId) {
        if (arr.some((d) => d.eventId === data.eventId)) {
          throw new Error('UNIQUE constraint failed: webhook_events.event_id')
        }
      }
      if (collection === 'users' && data.email) {
        if (arr.some((d) => String(d.email).toLowerCase() === String(data.email).toLowerCase())) {
          throw new Error('User with that email already exists')
        }
      }
      if (collection === 'coupons' && data.code) {
        data.code = String(data.code).trim().toUpperCase()
        if (arr.some((d) => d.code === data.code)) {
          throw new Error('Coupon code already exists')
        }
      }

      const now = new Date().toISOString()
      const id = String(data.id ?? `${collection}_${crypto.randomUUID().slice(0, 8)}`)
      const record: Doc = {
        ...deepClone(data),
        id,
        createdAt: now,
        updatedAt: now,
      }
      if (collection === 'users') {
        record.email = String(record.email).trim().toLowerCase()
        record._password = record.password ?? QA_TEST_PASSWORD
        delete record.password
      }
      arr.push(record)
      if (collection === 'product-variants' && record.product) {
        const pid = String(typeof record.product === 'object' ? (record.product as Doc).id : record.product)
        syncProductRollup(pid)
      }
      return hydrateRelations(collection, record, tables, depth)
    },
    async update({
      collection,
      id,
      where,
      data,
      depth = 1,
    }: {
      collection: string
      id?: string
      where?: Record<string, unknown>
      data: Record<string, unknown>
      depth?: number
    }) {
      checkFail(`${collection}:update`)
      const arr = getTable(collection)
      if (id) {
        const idx = arr.findIndex((d) => String(d.id) === String(id))
        if (idx === -1) throw new Error(`Not Found: ${collection}#${id}`)
        const updated: Doc = {
          ...arr[idx],
          ...deepClone(data),
          id: arr[idx].id,
          updatedAt: new Date().toISOString(),
        }
        if (collection === 'users' && data.password) {
          updated._password = data.password
          delete updated.password
        }
        arr[idx] = updated
        if (collection === 'product-variants' && updated.product) {
          const pid = String(typeof updated.product === 'object' ? (updated.product as Doc).id : updated.product)
          syncProductRollup(pid)
        }
        return hydrateRelations(collection, updated, tables, depth)
      }
      const matched = arr.filter((d) => matchesWhere(d, where))
      const docs: Doc[] = []
      for (const doc of matched) {
        Object.assign(doc, deepClone(data), { updatedAt: new Date().toISOString() })
        docs.push(hydrateRelations(collection, doc, tables, depth))
      }
      return { docs }
    },
    async delete({ collection, id }: { collection: string; id: string }) {
      checkFail(`${collection}:delete`)
      const arr = getTable(collection)
      const idx = arr.findIndex((d) => String(d.id) === String(id))
      if (idx === -1) throw new Error(`Not Found: ${collection}#${id}`)
      const [removed] = arr.splice(idx, 1)
      return removed
    },
    async login({
      collection,
      data,
    }: {
      collection: string
      data: { email: string; password: string }
    }) {
      checkFail(`${collection}:login`)
      const email = data.email.trim().toLowerCase()
      const user = getTable(collection).find((u) => String(u.email).toLowerCase() === email)
      if (!user || (user._password ?? QA_TEST_PASSWORD) !== data.password) {
        throw new Error('The email or password provided is incorrect.')
      }
      const token = `qa_jwt_${user.id}`
      tokens.set(token, String(user.id))
      return { user: { ...deepClone(user), collection }, token }
    },
    async auth({ headers }: { headers: Headers }) {
      const authHeader = headers.get('Authorization') || headers.get('authorization') || ''
      const token = authHeader.replace(/^JWT\s+/i, '').trim()
      if (!token) return { user: null }
      const userId = tokens.get(token)
      if (!userId) return { user: null }
      const user = getTable('users').find((u) => String(u.id) === userId)
      if (!user) return { user: null }
      return { user: { ...deepClone(user), collection: 'users' } }
    },
    async findGlobal({ slug }: { slug: string }) {
      checkFail(`global:${slug}:find`)
      return deepClone(globals.get(slug) ?? {})
    },
    async updateGlobal({ slug, data }: { slug: string; data: Record<string, unknown> }) {
      checkFail(`global:${slug}:update`)
      const next = { ...(globals.get(slug) ?? {}), ...deepClone(data) }
      globals.set(slug, next)
      return deepClone(next)
    },
    async forgotPassword(args: { email?: string; data?: { email: string } }) {
      checkFail('users:forgotPassword')
      const email = args.data?.email ?? args.email ?? ''
      const user = getTable('users').find((u) => String(u.email).toLowerCase() === email.toLowerCase())
      if (user) user.resetPasswordToken = `rst_${crypto.randomBytes(6).toString('hex')}`
      return user?.resetPasswordToken ?? null
    },
    async resetPassword(args: { token?: string; password?: string; data?: { token: string; password: string } }) {
      checkFail('users:resetPassword')
      const token = args.data?.token ?? args.token
      const password = args.data?.password ?? args.password
      if (!token || !password) throw new Error('Invalid or expired reset token.')
      const user = getTable('users').find((u) => u.resetPasswordToken === token)
      if (!user) throw new Error('Invalid or expired reset token.')
      user._password = password
      delete user.resetPasswordToken
      return { user: deepClone(user) }
    },
  }

  const seedDefaults = () => {
    tables.clear()
    globals.clear()
    tokens.clear()
    failureRules.clear()
    revalidatedTags.length = 0
    revalidatedPaths.length = 0

    globals.set('store-settings', {
      storeName: 'NexaStore',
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
    })
    globals.set('home-content', {
      announcementBar: 'Free insured shipping over ₹2,999 · GST tax invoices · 14-day returns',
      heroHeadline: 'Audio, desk, and charging gear built to last.',
    })

    const mediaDoc: Doc = {
      id: 'media_qa_1',
      alt: 'QA Sample Product',
      url: '/api/media/file/qa-sample.png',
      width: 1024,
      height: 1024,
      filesize: 2048,
      updatedAt: '2026-12-01T00:00:00.000Z',
    }
    getTable('media').push(mediaDoc)

    for (const u of Object.values(TEST_USERS)) {
      const id = `user_${u.key}`
      const doc: Doc = {
        id,
        email: u.email,
        name: u.name,
        phone: u.phone,
        role: u.role,
        status: 'active',
        emailVerified: true,
        gstin: u.gstin ?? '',
        storeCreditBalance: u.storeCreditBalance ?? 0,
        referralCode: u.referralCode ?? '',
        rtoCount: 0,
        totpEnabled: false,
        wishlist: [],
        addresses:
          u.key === 'customer'
            ? [{ ...TEST_ADDRESSES.bengaluru, id: 'addr_qa_1' }]
            : u.key === 'customer2'
              ? [{ ...TEST_ADDRESSES.mumbai, id: 'addr_qa_2' }]
              : [],
        _password: QA_TEST_PASSWORD,
      }
      getTable('users').push(doc)
      tokens.set(`qa_jwt_${id}`, id)
    }

    const catMap = new Map<string, string>()
    for (const c of TEST_CATEGORIES) {
      const id = `cat_${c.slug}`
      catMap.set(c.slug, id)
      getTable('categories').push({ ...c, id, image: mediaDoc.id })
    }
    const brandMap = new Map<string, string>()
    for (const b of TEST_BRANDS) {
      const id = `brand_${b.slug}`
      brandMap.set(b.slug, id)
      getTable('brands').push({ ...b, id })
    }
    const colMap = new Map<string, string>()
    for (const c of TEST_COLLECTIONS) {
      const id = `col_${c.slug}`
      colMap.set(c.slug, id)
      getTable('collections').push({ ...c, id, heroImage: mediaDoc.id })
    }

    const prodMap = new Map<string, string>()
    for (const p of TEST_PRODUCTS) {
      const prodId = `prod_${p.slug}`
      prodMap.set(p.slug, prodId)
      getTable('products').push({
        id: prodId,
        title: p.title,
        slug: p.slug,
        status: 'active',
        category: catMap.get(p.categorySlug),
        brand: brandMap.get(p.brandSlug),
        collections: p.collectionSlugs.map((s) => colMap.get(s)),
        shortDescription: p.shortDescription,
        description: p.description,
        hsnCode: p.hsnCode,
        gstRate: p.gstRate,
        codEligible: p.codEligible,
        isFeatured: p.isFeatured,
        isBestSeller: p.isBestSeller,
        isNewArrival: p.isNewArrival,
        warranty: '1 Year NexaStore India Doorstep Warranty',
        returnWindowDays: p.returnWindowDays,
        averageRating: 4.5,
        reviewCount: 0,
        specs: p.specs.map((s) => ({ ...s })),
        images: [{ media: mediaDoc.id, alt: p.title, isPrimary: true }],
        basePrice: p.variants[0].price,
        compareAtPrice: p.variants[0].compareAtPrice,
        totalStock: p.variants.reduce((sum, v) => sum + v.stock, 0),
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      })
      for (const v of p.variants) {
        getTable('product-variants').push({
          id: `var_${v.sku}`,
          product: prodId,
          ...v,
          reservedStock: 0,
          lowStockThreshold: 2,
          image: mediaDoc.id,
          isActive: true,
        })
      }
      syncProductRollup(prodId)
    }

    for (const c of TEST_COUPONS) {
      getTable('coupons').push({
        id: `coupon_${c.code}`,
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
        ...('productSlug' in c ? { applicableProducts: [prodMap.get(c.productSlug)!] } : {}),
        ...('categorySlug' in c ? { applicableCategories: [catMap.get(c.categorySlug)!] } : {}),
      })
    }

    for (const pg of TEST_POLICY_PAGES) {
      getTable('pages').push({
        id: `page_${pg.slug}`,
        slug: pg.slug,
        title: pg.title,
        _status: 'published',
        sections: [{ heading: pg.title, body: pg.body }],
      })
    }
  }

  seedDefaults()

  return {
    tables,
    globals,
    tokens,
    failureRules,
    revalidatedTags,
    revalidatedPaths,
    payload,
    async findBySlug(collection: string, slug: string, opts?: { depth?: number }) {
      const res = await payload.find({
        collection,
        where: { slug: { equals: slug } },
        limit: 1,
        depth: opts?.depth ?? 1,
      })
      return res.docs[0] ?? null
    },
    reset: seedDefaults,
    injectFailure(target: string, err = new Error('Simulated DB connection failure')) {
      failureRules.set(target, err)
    },
    clearFailures() {
      failureRules.clear()
    },
    seedDefaults,
    tokenForUser(email: string) {
      const found = getTable('users').find((u) => String(u.email).toLowerCase() === email.toLowerCase())
      if (!found) throw new Error(`Unknown test user ${email}`)
      return `qa_jwt_${found.id}`
    },
  }
}

export function createNextCookiesMock() {
  const store = new Map<string, string>()
  return {
    store,
    setCookie(name: string, value: string) {
      if (!value) store.delete(name)
      else store.set(name, value)
    },
    clear() {
      store.clear()
    },
    api: () => ({
      get(name: string) {
        const val = store.get(name)
        return val ? { name, value: val } : undefined
      },
      set(name: string, value: string, opts?: { maxAge?: number }) {
        if (!value || opts?.maxAge === 0) store.delete(name)
        else store.set(name, value)
      },
    }),
  }
}

export { convertPositionalParamsToPg, vi }
