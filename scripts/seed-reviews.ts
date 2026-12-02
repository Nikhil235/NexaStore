import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

async function main() {
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('@payload-config'),
  ])
  const payload = await getPayload({ config: await config })

  const prodRes = await payload.find({
    collection: 'products',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { slug: { equals: 'kora-reference-anc-headphones' } },
  })
  const product = prodRes.docs[0]
  if (!product) {
    console.log('[seed-reviews] Product kora-reference-anc-headphones not found')
    process.exit(0)
  }

  const usersRes = await payload.find({
    collection: 'users',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { role: { equals: 'customer' } },
  })
  const customerId = usersRes.docs[0]?.id ? String(usersRes.docs[0].id) : null
  if (!customerId) {
    console.log('[seed-reviews] No customer user found')
    process.exit(0)
  }

  const existing = await payload.find({
    collection: 'reviews',
    overrideAccess: true,
    depth: 0,
    limit: 10,
    where: { product: { equals: String(product.id) } },
  })

  if (existing.totalDocs === 0) {
    const samples = [
      {
        authorName: 'Aarav Sharma',
        rating: 5,
        title: 'Studio-grade clarity on flights & Bengaluru traffic',
        body: 'The hybrid ANC cuts cabin hum effortlessly without muting acoustic warmth. Multipoint switching between my MacBook Pro and Pixel works instantaneously, and the GST tax invoice arrived in my inbox within seconds.',
        isVerifiedPurchase: true,
        helpfulCount: 14,
      },
      {
        authorName: 'Rohan Mehta',
        rating: 5,
        title: 'Zero clamping fatigue during 8-hour edit sessions',
        body: 'Memory-foam earpads breathe noticeably better than Sony XM5 in humid Mumbai weather. Lossless USB-C DAC mode is an underrated bonus at my desk.',
        isVerifiedPurchase: true,
        helpfulCount: 9,
      },
      {
        authorName: 'Meera Nair',
        rating: 4,
        title: 'Balanced tuning and solid anodized aluminum yoke',
        body: 'Sub-bass stays tight and vocals sound natural out of the box. Delivery to Kochi took 3 days via BlueDart with tamper-proof packaging.',
        isVerifiedPurchase: true,
        helpfulCount: 5,
      },
      {
        authorName: 'Siddharth Iyer',
        rating: 5,
        title: 'Quick 10-minute USB-C top-up lasts a full workday',
        body: 'Replaced two separate pairs for office calls and studio listening. Call mic isolation handles background fan noise remarkably well.',
        isVerifiedPurchase: true,
        helpfulCount: 3,
      },
    ]

    for (const r of samples) {
      const created = await payload.create({
        collection: 'reviews',
        overrideAccess: true,
        data: {
          product: String(product.id),
          user: customerId,
          status: 'approved',
          ...r,
        },
      })
      if (created.status !== 'approved') {
        await payload.update({
          collection: 'reviews',
          id: String(created.id),
          overrideAccess: true,
          data: { status: 'approved' },
        })
      }
    }
    console.log('[seed-reviews] Seeded 4 approved reviews for kora-reference-anc-headphones.')
  } else {
    let approvedCount = 0
    for (const r of existing.docs) {
      if (r.status !== 'approved') {
        await payload.update({
          collection: 'reviews',
          id: String(r.id),
          overrideAccess: true,
          data: { status: 'approved' },
        })
        approvedCount += 1
      }
    }
    console.log(`[seed-reviews] Found ${existing.totalDocs} review(s); approved ${approvedCount}.`)
  }

  if (typeof payload.db?.destroy === 'function') {
    await payload.db.destroy()
  }
  process.exit(0)
}

main().catch((err) => {
  console.error('[seed-reviews] Error:', err)
  process.exit(1)
})
