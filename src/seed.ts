import dotenv from 'dotenv'
import path from 'path'
import sharp from 'sharp'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

type PayloadInstance = Awaited<ReturnType<(typeof import('payload'))['getPayload']>>

interface StudioImageSpec {
  key: string
  filename: string
  alt: string
  width: number
  height: number
  bg: string
  accent: string
  label: string
  sublabel: string
  shape: 'circle' | 'arch' | 'rect' | 'grid'
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

async function renderStudioPng(spec: StudioImageSpec): Promise<Buffer> {
  const { width, height, bg, accent, label, sublabel, shape } = spec
  const cx = Math.round(width / 2)
  const cy = Math.round(height * 0.44)
  const minDim = Math.min(width, height)

  let graphic = ''
  if (shape === 'circle') {
    const r = Math.round(minDim * 0.25)
    graphic = `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${accent}" stroke-width="4" opacity="0.9"/>
      <circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.68)}" fill="${accent}" opacity="0.16"/>
      <circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.34)}" fill="${accent}" opacity="0.85"/>
    `
  } else if (shape === 'arch') {
    const w = Math.round(minDim * 0.38)
    const h = Math.round(minDim * 0.44)
    const x = cx - Math.round(w / 2)
    const y = cy - Math.round(h / 2)
    graphic = `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.round(w / 2)}" fill="${accent}" opacity="0.18" stroke="${accent}" stroke-width="3"/>
      <line x1="${cx}" y1="${y + 24}" x2="${cx}" y2="${y + h - 24}" stroke="${accent}" stroke-width="2" opacity="0.6"/>
    `
  } else if (shape === 'grid') {
    const s = Math.round(minDim * 0.16)
    graphic = `
      <rect x="${cx - s - 10}" y="${cy - s - 10}" width="${s}" height="${s}" rx="12" fill="${accent}" opacity="0.8"/>
      <rect x="${cx + 10}" y="${cy - s - 10}" width="${s}" height="${s}" rx="12" fill="${accent}" opacity="0.35"/>
      <rect x="${cx - s - 10}" y="${cy + 10}" width="${s}" height="${s}" rx="12" fill="${accent}" opacity="0.35"/>
      <rect x="${cx + 10}" y="${cy + 10}" width="${s}" height="${s}" rx="12" fill="${accent}" opacity="0.6"/>
    `
  } else {
    const w = Math.round(minDim * 0.48)
    const h = Math.round(minDim * 0.32)
    graphic = `
      <rect x="${cx - Math.round(w / 2)}" y="${cy - Math.round(h / 2)}" width="${w}" height="${h}" rx="20" fill="${accent}" opacity="0.15" stroke="${accent}" stroke-width="3"/>
      <rect x="${cx - Math.round(w / 3)}" y="${cy - Math.round(h / 5)}" width="${Math.round((w * 2) / 3)}" height="${Math.round((h * 2) / 5)}" rx="10" fill="${accent}" opacity="0.75"/>
    `
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="${bg}"/>
      <rect x="28" y="28" width="${width - 56}" height="${height - 56}" rx="24" fill="none" stroke="${accent}" stroke-opacity="0.2" stroke-width="1.5"/>
      ${graphic}
      <text x="${cx}" y="${Math.round(height * 0.80)}" text-anchor="middle" font-family="Georgia, serif" font-size="${Math.round(minDim * 0.055)}" fill="#111110">${escapeXml(label)}</text>
      <text x="${cx}" y="${Math.round(height * 0.87)}" text-anchor="middle" font-family="monospace" font-size="${Math.round(minDim * 0.025)}" letter-spacing="3" fill="#57534E">${escapeXml(sublabel.toUpperCase())}</text>
    </svg>
  `

  return sharp(Buffer.from(svg)).png().toBuffer()
}

async function ensureMedia(payload: PayloadInstance, spec: StudioImageSpec): Promise<string> {
  const existing = await payload.find({
    collection: 'media',
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { alt: { equals: spec.alt } },
  })
  if (existing.docs[0]) {
    return String(existing.docs[0].id)
  }

  const pngBuffer = await renderStudioPng(spec)
  const created = await payload.create({
    collection: 'media',
    overrideAccess: true,
    context: { disableRevalidate: true },
    data: {
      alt: spec.alt,
    },
    file: {
      data: pngBuffer,
      mimetype: 'image/png',
      name: spec.filename,
      size: pngBuffer.length,
    },
  })
  return String(created.id)
}

function getRequiredSeedEnv(key: string): string {
  const val = process.env[key]?.trim()
  if (!val) {
    throw new Error(
      `[seed] Missing required environment variable "${key}". Define SEED_* variables in .env.local before running pnpm seed.`,
    )
  }
  return val
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('[seed] Refusing to run development seed script in NODE_ENV=production.')
  }

  const adminEmail = getRequiredSeedEnv('SEED_ADMIN_EMAIL').toLowerCase()
  const adminPassword = getRequiredSeedEnv('SEED_ADMIN_PASSWORD')
  const superAdminEmail = getRequiredSeedEnv('SEED_SUPER_ADMIN_EMAIL').toLowerCase()
  const superAdminPassword = getRequiredSeedEnv('SEED_SUPER_ADMIN_PASSWORD')
  const customerEmail = getRequiredSeedEnv('SEED_CUSTOMER_EMAIL').toLowerCase()
  const customerPassword = getRequiredSeedEnv('SEED_CUSTOMER_PASSWORD')

  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('@payload-config'),
  ])

  const payloadConfig = await config
  const payload = await getPayload({ config: payloadConfig })

  console.log('[seed] Connected to SQLite Payload instance. Seeding NexaStore...')

  // 1. Payload CMS Admin (`admins`)
  const existingCmsAdmin = await payload.find({
    collection: 'admins',
    overrideAccess: true,
    limit: 1,
    where: { email: { equals: adminEmail } },
  })
  if (!existingCmsAdmin.docs[0]) {
    await payload.create({
      collection: 'admins',
      overrideAccess: true,
      data: {
        email: adminEmail,
        password: adminPassword,
      },
    })
  }

  // 2. Super Admin (`users`)
  const existingSuperAdmin = await payload.find({
    collection: 'users',
    overrideAccess: true,
    limit: 1,
    where: { email: { equals: superAdminEmail } },
  })
  if (!existingSuperAdmin.docs[0]) {
    await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        name: 'Vikramaditya Rao',
        email: superAdminEmail,
        password: superAdminPassword,
        phone: '+91 80 4120 8890',
        role: 'super_admin',
        status: 'active',
        emailVerified: true,
      },
    })
  }

  // 3. Customer Account (`users`)
  const existingCustomer = await payload.find({
    collection: 'users',
    overrideAccess: true,
    limit: 1,
    where: { email: { equals: customerEmail } },
  })
  if (!existingCustomer.docs[0]) {
    await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        name: 'Aarav Sharma',
        email: customerEmail,
        password: customerPassword,
        phone: '+91 98801 55432',
        role: 'customer',
        status: 'active',
        emailVerified: true,
        gstin: '29AABCA1234F1Z5',
        addresses: [
          {
            label: 'Bengaluru Studio (Intra-State)',
            fullName: 'Aarav Sharma',
            phone: '+91 98801 55432',
            line1: '42, 12th Main Road, Indiranagar',
            line2: 'HAL 2nd Stage',
            landmark: 'Near Metro Pillar 78',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: '560038',
            country: 'India',
            isDefaultShipping: true,
            isDefaultBilling: true,
          },
          {
            label: 'Mumbai Residence (Inter-State)',
            fullName: 'Aarav Sharma',
            phone: '+91 98801 55432',
            line1: '704 Sea Breeze, Carter Road',
            line2: 'Bandra West',
            landmark: 'Opposite Joggers Park',
            city: 'Mumbai',
            state: 'Maharashtra',
            pincode: '400050',
            country: 'India',
            isDefaultShipping: false,
            isDefaultBilling: false,
          },
        ],
      },
    })
  }

  // 4. Tags
  const tagNames = ['Flagship', 'Acoustic', 'CNC Aluminum', 'GaN Power', 'Travel Ready', 'Studio Desk']
  for (const name of tagNames) {
    const found = await payload.find({
      collection: 'tags',
      overrideAccess: true,
      limit: 1,
      where: { name: { equals: name } },
    })
    if (!found.docs[0]) {
      await payload.create({
        collection: 'tags',
        overrideAccess: true,
        data: { name },
      })
    }
  }

  // 5. Hero & Promo Media
  const heroMediaId = await ensureMedia(payload, {
    key: 'hero',
    filename: 'nexastore-hero-studio.png',
    alt: 'NexaStore Autumn Winter 2026 Studio Hardware Collection',
    width: 1200,
    height: 800,
    bg: '#F2EFEA',
    accent: '#9A5524',
    label: 'NexaStore Studio 2026',
    sublabel: 'Architectural Audio & Desk Instruments',
    shape: 'arch',
  })
  const promoMediaId = await ensureMedia(payload, {
    key: 'promo',
    filename: 'nexastore-promo-desk.png',
    alt: 'NexaStore CNC Aluminum Desk Ritual',
    width: 1200,
    height: 800,
    bg: '#EAE5DC',
    accent: '#1E6B45',
    label: 'The Desk Ritual',
    sublabel: 'Save 10% With NEXA10',
    shape: 'grid',
  })

  // 6. Categories (5)
  const categorySeeds = [
    {
      name: 'Audio & Acoustics',
      slug: 'audio-acoustics',
      description: 'Planar magnetic headphones, studio DACs, and precision acoustic monitors.',
      seoTitle: 'Audio & Acoustics — Headphones & DACs | NexaStore India',
      seoDescription: 'Shop studio headphones, portable DAC amplifiers, and wireless ANC monitors in India.',
      bg: '#EFECE6',
      accent: '#9A5524',
      shape: 'circle' as const,
    },
    {
      name: 'Desk & Workspace',
      slug: 'desk-workspace',
      description: 'CNC-machined keyboards, architectural task lighting, and merino desk mats.',
      seoTitle: 'Desk & Workspace — Mechanical Keyboards & Lamps | NexaStore India',
      seoDescription: 'Ergonomic CNC keyboards, monitor bars, and studio desk essentials.',
      bg: '#EAE7E0',
      accent: '#111110',
      shape: 'rect' as const,
    },
    {
      name: 'Power & Charging',
      slug: 'power-charging',
      description: 'High-efficiency GaN chargers, MagSafe stands, and braided USB4 power cables.',
      seoTitle: 'Power & Charging — GaN Adapters & Power Banks | NexaStore India',
      seoDescription: 'BIS-certified GaN USB-C chargers and magnetic wireless docks for India.',
      bg: '#EEF1EC',
      accent: '#1E6B45',
      shape: 'grid' as const,
    },
    {
      name: 'Wearables & Time',
      slug: 'wearables-time',
      description: 'Minimalist titanium smart rings, field watches, and tactile desk timers.',
      seoTitle: 'Wearables & Time — Titanium Rings & Field Watches | NexaStore India',
      seoDescription: 'Precision timepieces and distraction-free focus timers.',
      bg: '#F1ECE7',
      accent: '#7C4D2B',
      shape: 'circle' as const,
    },
    {
      name: 'Everyday Carry',
      slug: 'everyday-carry',
      description: 'Ballistic nylon tech folios, anodized key organizers, and insulated studio flasks.',
      seoTitle: 'Everyday Carry — Tech Folios & Organizers | NexaStore India',
      seoDescription: 'Thoughtfully engineered sleeves, organizers, and carry essentials.',
      bg: '#EBEAE6',
      accent: '#3F3E3A',
      shape: 'arch' as const,
    },
  ]

  const categoryIds = new Map<string, string>()
  for (const cat of categorySeeds) {
    const mediaId = await ensureMedia(payload, {
      key: `cat-${cat.slug}`,
      filename: `cat-${cat.slug}.png`,
      alt: `${cat.name} Category Showcase`,
      width: 900,
      height: 1125,
      bg: cat.bg,
      accent: cat.accent,
      label: cat.name,
      sublabel: 'Curated World',
      shape: cat.shape,
    })

    const existing = await payload.find({
      collection: 'categories',
      overrideAccess: true,
      limit: 1,
      where: { slug: { equals: cat.slug } },
    })
    if (existing.docs[0]) {
      categoryIds.set(cat.slug, String(existing.docs[0].id))
    } else {
      const created = await payload.create({
        collection: 'categories',
        overrideAccess: true,
        context: { disableRevalidate: true },
        data: {
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          image: mediaId,
          isActive: true,
          seoTitle: cat.seoTitle,
          seoDescription: cat.seoDescription,
        },
      })
      categoryIds.set(cat.slug, String(created.id))
    }
  }

  // 7. Brands (5)
  const brandSeeds = [
    { name: 'Kora Acoustics', slug: 'kora-acoustics', description: 'Bengaluru-tuned studio headphones and balanced DACs.' },
    { name: 'Monolith Lab', slug: 'monolith-lab', description: 'CNC-milled 6063 aluminum keyboards and desk hardware.' },
    { name: 'VoltCraft', slug: 'voltcraft', description: 'High-density GaN power electronics built for Indian grids.' },
    { name: 'ChronoWorks', slug: 'chronoworks', description: 'Quiet mechanical timers and titanium wearables.' },
    { name: 'Atelier Carry', slug: 'atelier-carry', description: 'Weather-sealed Cordura and anodized EDC organizers.' },
  ]

  const brandIds = new Map<string, string>()
  for (const b of brandSeeds) {
    const existing = await payload.find({
      collection: 'brands',
      overrideAccess: true,
      limit: 1,
      where: { slug: { equals: b.slug } },
    })
    if (existing.docs[0]) {
      brandIds.set(b.slug, String(existing.docs[0].id))
    } else {
      const created = await payload.create({
        collection: 'brands',
        overrideAccess: true,
        context: { disableRevalidate: true },
        data: { ...b, isActive: true },
      })
      brandIds.set(b.slug, String(created.id))
    }
  }

  // 8. Collections (3)
  const collectionSeeds = [
    {
      name: 'Studio Essentials',
      slug: 'studio-essentials',
      tagline: 'Tactile hardware for calm, uninterrupted deep work.',
      description: 'Foundational acoustic and desk objects crafted in brushed aluminum and acoustic felt.',
      isFeatured: true,
      bg: '#F0ECE4',
      accent: '#9A5524',
    },
    {
      name: 'Travel Power Kit',
      slug: 'travel-power-kit',
      tagline: 'Single-bag GaN power and noise isolation for flight days.',
      description: 'Compact multi-port chargers, USB4 cables, and travel folios engineered for transit.',
      isFeatured: true,
      bg: '#E8EDE8',
      accent: '#1E6B45',
    },
    {
      name: 'Obsidian Reserve',
      slug: 'obsidian-reserve',
      tagline: 'Numbered matte-black editions with titanium accents.',
      description: 'Limited-run studio hardware finished in bead-blasted obsidian anodizing.',
      isFeatured: true,
      bg: '#ECE9E4',
      accent: '#111110',
    },
  ]

  const collectionIds = new Map<string, string>()
  for (const col of collectionSeeds) {
    const mediaId = await ensureMedia(payload, {
      key: `col-${col.slug}`,
      filename: `col-${col.slug}.png`,
      alt: `${col.name} Lookbook`,
      width: 1200,
      height: 750,
      bg: col.bg,
      accent: col.accent,
      label: col.name,
      sublabel: 'Editorial Lookbook',
      shape: 'arch',
    })
    const existing = await payload.find({
      collection: 'collections',
      overrideAccess: true,
      limit: 1,
      where: { slug: { equals: col.slug } },
    })
    if (existing.docs[0]) {
      collectionIds.set(col.slug, String(existing.docs[0].id))
    } else {
      const created = await payload.create({
        collection: 'collections',
        overrideAccess: true,
        context: { disableRevalidate: true },
        data: {
          name: col.name,
          slug: col.slug,
          tagline: col.tagline,
          description: col.description,
          image: mediaId,
          isFeatured: col.isFeatured,
          isActive: true,
          seoTitle: `${col.name} | NexaStore India`,
          seoDescription: col.tagline,
        },
      })
      collectionIds.set(col.slug, String(created.id))
    }
  }

  // 9. Products (12) + 24 Variants
  const productSeeds = [
    {
      title: 'Kora Reference ANC Headphones',
      slug: 'kora-reference-anc-headphones',
      categorySlug: 'audio-acoustics',
      brandSlug: 'kora-acoustics',
      collectionSlugs: ['studio-essentials', 'obsidian-reserve'],
      shortDescription: '40mm beryllium-coated dynamic drivers with hybrid adaptive ANC and 48-hour battery.',
      description:
        'Engineered for long listening and studio mixing sessions, the Kora Reference pairs CNC-machined yokes with breathable lambskin pads and lossless USB-C DAC audio.',
      hsnCode: '8518',
      gstRate: '18' as const,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: true,
      codEligible: true,
      tags: ['Acoustic', 'Flagship', 'ANC'],
      specs: [
        { label: 'Driver', value: '40mm Beryllium Dynamic' },
        { label: 'Battery', value: '48 hrs ANC On / USB-C Lossless' },
        { label: 'Weight', value: '278g' },
      ],
      bg: '#F3EFE8',
      accent: '#9A5524',
      shape: 'circle' as const,
      variants: [
        { title: 'Obsidian Black / Standard', sku: 'KORA-ANC-BLK', color: 'Obsidian Black', hex: '#141413', edition: 'Standard', price: 18999, compareAt: 22999, cost: 11500, stock: 24, weight: 480 },
        { title: 'Warm Sand / Studio Pack', sku: 'KORA-ANC-SND', color: 'Warm Sand', hex: '#D6CEC2', edition: 'Studio Pack', price: 20499, compareAt: 24499, cost: 12400, stock: 14, weight: 520 },
      ],
    },
    {
      title: 'Kora Pulse True Wireless IEMs',
      slug: 'kora-pulse-tws-iems',
      categorySlug: 'audio-acoustics',
      brandSlug: 'kora-acoustics',
      collectionSlugs: ['travel-power-kit'],
      shortDescription: 'Dual-armature wireless in-ear monitors with LDAC and machined steel charging case.',
      description:
        'Pocket-sized acoustic clarity with custom Knowles balanced armature tweeters, multipoint Bluetooth 5.4, and IPX5 sweat resistance.',
      hsnCode: '8518',
      gstRate: '18' as const,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: false,
      codEligible: true,
      tags: ['Acoustic', 'Travel Ready'],
      specs: [
        { label: 'Codecs', value: 'LDAC, AAC, SBC' },
        { label: 'Playtime', value: '8h + 28h Case' },
      ],
      bg: '#ECE9E2',
      accent: '#7C4D2B',
      shape: 'circle' as const,
      variants: [
        { title: 'Graphite / Standard', sku: 'KORA-PLS-GRP', color: 'Graphite', hex: '#2E2E2C', edition: 'Standard', price: 7999, compareAt: 9999, cost: 4500, stock: 35, weight: 140 },
        { title: 'Raw Silver / Standard', sku: 'KORA-PLS-SLV', color: 'Raw Silver', hex: '#C9C6BE', edition: 'Standard', price: 8299, compareAt: 9999, cost: 4700, stock: 18, weight: 140 },
      ],
    },
    {
      title: 'Kora Aria Desktop DAC & Amp',
      slug: 'kora-aria-desktop-dac',
      categorySlug: 'audio-acoustics',
      brandSlug: 'kora-acoustics',
      collectionSlugs: ['studio-essentials'],
      shortDescription: 'Balanced 4.4mm + 6.35mm desktop headphone DAC powered by ESS Sabre architecture.',
      description:
        'A weighted billet aluminum volume dial and ultra-low-noise linear stage deliver effortless headroom for high-impedance studio headphones.',
      hsnCode: '8518',
      gstRate: '18' as const,
      isFeatured: true,
      isNewArrival: false,
      isBestSeller: true,
      codEligible: true,
      tags: ['Acoustic', 'CNC Aluminum', 'Studio Desk'],
      specs: [
        { label: 'DAC Chip', value: 'ES9039Q2M' },
        { label: 'Outputs', value: '4.4mm Balanced & 6.35mm SE' },
      ],
      bg: '#F0ECE4',
      accent: '#111110',
      shape: 'rect' as const,
      variants: [
        { title: 'Anodized Charcoal / 230V IN', sku: 'KORA-DAC-CHR', color: 'Charcoal', hex: '#1F1E1C', edition: '230V India', price: 14999, compareAt: 17999, cost: 8800, stock: 16, weight: 780 },
        { title: 'Bead-Blasted Silver / 230V IN', sku: 'KORA-DAC-SLV', color: 'Silver', hex: '#D4D2CC', edition: '230V India', price: 14999, compareAt: 17999, cost: 8800, stock: 10, weight: 780 },
      ],
    },
    {
      title: 'Monolith M75 Wireless Mechanical Keyboard',
      slug: 'monolith-m75-mechanical-keyboard',
      categorySlug: 'desk-workspace',
      brandSlug: 'monolith-lab',
      collectionSlugs: ['studio-essentials', 'obsidian-reserve'],
      shortDescription: '75% gasket-mounted CNC 6063 aluminum keyboard with hot-swap tactile switches and QMK/VIA.',
      description:
        'Precision-milled from a single block of aluminum with triple-layer Poron acoustic dampening, PBT dye-sub keycaps, and tri-mode 2.4GHz / Bluetooth / USB-C connectivity.',
      hsnCode: '8471',
      gstRate: '18' as const,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: true,
      codEligible: true,
      tags: ['CNC Aluminum', 'Studio Desk', 'Flagship'],
      specs: [
        { label: 'Layout', value: '75% (82 Keys + Rotary Knob)' },
        { label: 'Chassis', value: '6063 CNC Anodized Aluminum' },
      ],
      bg: '#EAE6DD',
      accent: '#9A5524',
      shape: 'rect' as const,
      variants: [
        { title: 'Obsidian / Tactile Brown', sku: 'MONO-M75-OBS-BRN', color: 'Obsidian', hex: '#151514', edition: 'Tactile Brown', price: 12999, compareAt: 15499, cost: 7400, stock: 22, weight: 1650 },
        { title: 'Alabaster Stone / Linear Red', sku: 'MONO-M75-STN-RED', color: 'Alabaster', hex: '#E6E1D6', edition: 'Linear Red', price: 13499, compareAt: 15999, cost: 7700, stock: 15, weight: 1650 },
      ],
    },
    {
      title: 'Monolith L1 Architectural Light Bar',
      slug: 'monolith-l1-monitor-light-bar',
      categorySlug: 'desk-workspace',
      brandSlug: 'monolith-lab',
      collectionSlugs: ['studio-essentials'],
      shortDescription: 'Asymmetric zero-glare monitor illumination with CRI 97+ LEDs and wireless brass puck.',
      description:
        'Illuminates your desk surface without casting screen reflections. Stepless 2700K–6500K color temperature via a weighted magnetic wireless controller.',
      hsnCode: '9405',
      gstRate: '18' as const,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: true,
      codEligible: true,
      tags: ['Studio Desk', 'CNC Aluminum'],
      specs: [
        { label: 'Color Accuracy', value: 'CRI Ra > 97' },
        { label: 'Dimming', value: 'Wireless Rotary Puck' },
      ],
      bg: '#EFECE6',
      accent: '#B45309',
      shape: 'arch' as const,
      variants: [
        { title: 'Matte Black / 50cm', sku: 'MONO-L1-BLK', color: 'Matte Black', hex: '#181817', edition: '50cm Bar', price: 6499, compareAt: 7999, cost: 3600, stock: 30, weight: 820 },
        { title: 'Brushed Bronze / 50cm', sku: 'MONO-L1-BRZ', color: 'Bronze', hex: '#9A5524', edition: '50cm Bar', price: 6999, compareAt: 8499, cost: 3900, stock: 12, weight: 820 },
      ],
    },
    {
      title: 'Monolith Merino & Cork Desk Mat',
      slug: 'monolith-merino-cork-desk-mat',
      categorySlug: 'desk-workspace',
      brandSlug: 'monolith-lab',
      collectionSlugs: ['studio-essentials'],
      shortDescription: '900×400mm Australian merino felt top bonded to anti-slip Portuguese natural cork.',
      description:
        'Acoustic-soft workspace anchor that frames your keyboard and trackpad while protecting hardwood desks.',
      hsnCode: '5602',
      gstRate: '12' as const,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: false,
      codEligible: true,
      tags: ['Studio Desk'],
      specs: [
        { label: 'Dimensions', value: '900 × 400 × 4 mm' },
        { label: 'Materials', value: 'Merino Wool Felt + Natural Cork' },
      ],
      bg: '#EBE7DF',
      accent: '#57534E',
      shape: 'rect' as const,
      variants: [
        { title: 'Charcoal Heather / Large', sku: 'MONO-MAT-CHR-L', color: 'Charcoal', hex: '#383633', edition: '900×400mm', price: 2499, compareAt: 2999, cost: 1100, stock: 45, weight: 550 },
        { title: 'Warm Oat / Large', sku: 'MONO-MAT-OAT-L', color: 'Warm Oat', hex: '#CFC7B8', edition: '900×400mm', price: 2499, compareAt: 2999, cost: 1100, stock: 28, weight: 550 },
      ],
    },
    {
      title: 'VoltCraft 140W GaN Pro Charger',
      slug: 'voltcraft-140w-gan-pro-charger',
      categorySlug: 'power-charging',
      brandSlug: 'voltcraft',
      collectionSlugs: ['travel-power-kit', 'studio-essentials'],
      shortDescription: '4-port PD 3.1 GaN wall adapter with native BIS-certified Indian Type-D/M plug.',
      description:
        'Powers two laptops simultaneously at up to 140W single-port PD 3.1 output with real-time thermal monitoring and surge protection tailored for Indian power lines.',
      hsnCode: '8504',
      gstRate: '18' as const,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: true,
      codEligible: true,
      tags: ['GaN Power', 'Travel Ready', 'Flagship'],
      specs: [
        { label: 'Max Output', value: '140W USB-C PD 3.1 (3× USB-C, 1× USB-A)' },
        { label: 'Safety', value: 'BIS IS-13252 Certified' },
      ],
      bg: '#EBF0EC',
      accent: '#1E6B45',
      shape: 'grid' as const,
      variants: [
        { title: 'Obsidian Matte / India Plug', sku: 'VOLT-140-BLK', color: 'Obsidian', hex: '#161615', edition: '140W 4-Port', price: 5499, compareAt: 6999, cost: 2900, stock: 50, weight: 320 },
        { title: 'Slate Grey / With 240W Cable', sku: 'VOLT-140-SLT-KIT', color: 'Slate', hex: '#63666A', edition: 'With 2m 240W Cable', price: 6199, compareAt: 7699, cost: 3300, stock: 30, weight: 410 },
      ],
    },
    {
      title: 'VoltCraft MagCore 3-in-1 Qi2 Stand',
      slug: 'voltcraft-magcore-qi2-stand',
      categorySlug: 'power-charging',
      brandSlug: 'voltcraft',
      collectionSlugs: ['studio-essentials'],
      shortDescription: 'Weighted zinc-alloy 15W Qi2 magnetic bedside & desk charging dock.',
      description:
        'Delivers fast 15W Qi2 magnetic alignment for iPhone and Qi2 Android flagships alongside dedicated pads for earbuds and smartwatches.',
      hsnCode: '8504',
      gstRate: '18' as const,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: false,
      codEligible: true,
      tags: ['GaN Power', 'Studio Desk'],
      specs: [
        { label: 'Wireless Output', value: '15W Qi2 + 5W Buds + 5W Watch' },
        { label: 'Base', value: 'Weighted 640g Zinc Alloy' },
      ],
      bg: '#EDF0EC',
      accent: '#1E6B45',
      shape: 'arch' as const,
      variants: [
        { title: 'Matte Titanium / Stand', sku: 'VOLT-QI2-TIT', color: 'Titanium', hex: '#7A7872', edition: 'Standard', price: 4999, compareAt: 5999, cost: 2600, stock: 26, weight: 640 },
        { title: 'Obsidian / Stand', sku: 'VOLT-QI2-OBS', color: 'Obsidian', hex: '#191918', edition: 'Standard', price: 4999, compareAt: 5999, cost: 2600, stock: 20, weight: 640 },
      ],
    },
    {
      title: 'VoltCraft 20K Flight-Safe Power Bank',
      slug: 'voltcraft-20k-power-bank',
      categorySlug: 'power-charging',
      brandSlug: 'voltcraft',
      collectionSlugs: ['travel-power-kit'],
      shortDescription: '20,000mAh / 100W bi-directional USB-C laptop power bank with OLED wattage readout.',
      description:
        'DGCA cabin-approved 74Wh capacity charges a MacBook Pro or Ultrabook at full speed on flights and trains.',
      hsnCode: '8507',
      gstRate: '18' as const,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: false,
      codEligible: true,
      tags: ['GaN Power', 'Travel Ready'],
      specs: [
        { label: 'Capacity', value: '20,000 mAh (74Wh Flight-Safe)' },
        { label: 'Output', value: '100W PD USB-C + 30W USB-C' },
      ],
      bg: '#E8EDE9',
      accent: '#1E6B45',
      shape: 'rect' as const,
      variants: [
        { title: 'Space Black / 20,000mAh', sku: 'VOLT-20K-BLK', color: 'Space Black', hex: '#1B1B1A', edition: '100W PD', price: 4499, compareAt: 5499, cost: 2400, stock: 40, weight: 390 },
        { title: 'Sage Mist / 20,000mAh', sku: 'VOLT-20K-SAG', color: 'Sage', hex: '#5D7366', edition: '100W PD', price: 4699, compareAt: 5499, cost: 2500, stock: 19, weight: 390 },
      ],
    },
    {
      title: 'ChronoWorks Titanium Field Watch 38',
      slug: 'chronoworks-titanium-field-watch-38',
      categorySlug: 'wearables-time',
      brandSlug: 'chronoworks',
      collectionSlugs: ['obsidian-reserve'],
      shortDescription: 'Grade-5 brushed titanium 38mm field watch with sapphire crystal and Miyota 9039 automatic.',
      description:
        'Ultra-light 48g case with anti-reflective sapphire glass, Super-LumiNova indices, and 100m water resistance.',
      hsnCode: '9102',
      gstRate: '18' as const,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: false,
      codEligible: false,
      tags: ['Flagship', 'Travel Ready'],
      specs: [
        { label: 'Case', value: '38mm Grade-5 Brushed Titanium' },
        { label: 'Movement', value: 'Miyota 9039 High-Beat Automatic' },
      ],
      bg: '#F2EDE7',
      accent: '#9A5524',
      shape: 'circle' as const,
      variants: [
        { title: 'Natural Titanium / FKM Black', sku: 'CHRN-T38-NAT', color: 'Natural Titanium', hex: '#8F8D88', edition: '38mm Auto', price: 27999, compareAt: 32999, cost: 16500, stock: 9, weight: 190 },
        { title: 'DLC Obsidian / Olive Canvas', sku: 'CHRN-T38-DLC', color: 'DLC Obsidian', hex: '#1B1B1A', edition: '38mm Auto', price: 29499, compareAt: 34999, cost: 17500, stock: 7, weight: 190 },
      ],
    },
    {
      title: 'ChronoWorks Pomodoro Brass Timer',
      slug: 'chronoworks-pomodoro-brass-timer',
      categorySlug: 'wearables-time',
      brandSlug: 'chronoworks',
      collectionSlugs: ['studio-essentials'],
      shortDescription: 'Screen-free rotary focus timer with quiet e-ink dial and haptic desk chime.',
      description:
        'Turn the knurled solid brass bezel to set 15, 25, or 50-minute deep-work intervals without touching your phone.',
      hsnCode: '9106',
      gstRate: '18' as const,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: false,
      codEligible: true,
      tags: ['Studio Desk'],
      specs: [
        { label: 'Material', value: 'Machined Brass & Matte Polymer' },
        { label: 'Battery', value: '6 Months per USB-C Charge' },
      ],
      bg: '#EFE9E1',
      accent: '#9A5524',
      shape: 'circle' as const,
      variants: [
        { title: 'Satin Brass / 65mm', sku: 'CHRN-TMR-BRS', color: 'Satin Brass', hex: '#B4833E', edition: 'Standard', price: 3499, compareAt: 4299, cost: 1700, stock: 32, weight: 280 },
        { title: 'Obsidian Matte / 65mm', sku: 'CHRN-TMR-OBS', color: 'Obsidian', hex: '#1A1A19', edition: 'Standard', price: 3299, compareAt: 3999, cost: 1600, stock: 25, weight: 280 },
      ],
    },
    {
      title: 'Atelier Ballistic Tech Folio',
      slug: 'atelier-ballistic-tech-folio',
      categorySlug: 'everyday-carry',
      brandSlug: 'atelier-carry',
      collectionSlugs: ['travel-power-kit', 'obsidian-reserve'],
      shortDescription: '1680D Cordura ballistic nylon tech organizer with YKK AquaGuard zippers.',
      description:
        'Keeps GaN chargers, SSDs, Apple Pencil, passports, and coiled USB-C cables flat and tangle-free inside any backpack.',
      hsnCode: '4202',
      gstRate: '18' as const,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: false,
      codEligible: true,
      tags: ['Travel Ready'],
      specs: [
        { label: 'Shell', value: '1680D Ballistic Cordura + YKK AquaGuard' },
        { label: 'Capacity', value: '2.2 Liters · Accordion Pockets' },
      ],
      bg: '#ECEBE6',
      accent: '#3F3E3A',
      shape: 'arch' as const,
      variants: [
        { title: 'Pitch Black / Standard', sku: 'ATEL-FOL-BLK', color: 'Pitch Black', hex: '#171716', edition: 'Standard', price: 2999, compareAt: 3699, cost: 1400, stock: 42, weight: 310 },
        { title: 'Olive Slate / Standard', sku: 'ATEL-FOL-OLV', color: 'Olive Slate', hex: '#525A4E', edition: 'Standard', price: 2999, compareAt: 3699, cost: 1400, stock: 28, weight: 310 },
      ],
    },
  ]

  for (const prod of productSeeds) {
    const prodMediaId = await ensureMedia(payload, {
      key: `prod-${prod.slug}`,
      filename: `prod-${prod.slug}.png`,
      alt: prod.title,
      width: 900,
      height: 900,
      bg: prod.bg,
      accent: prod.accent,
      label: prod.title.split(' ').slice(0, 3).join(' '),
      sublabel: prod.variants[0]?.sku ?? 'NEXASTORE',
      shape: prod.shape,
    })

    const existingProd = await payload.find({
      collection: 'products',
      overrideAccess: true,
      limit: 1,
      where: { slug: { equals: prod.slug } },
    })

    let productId: string
    if (existingProd.docs[0]) {
      productId = String(existingProd.docs[0].id)
    } else {
      const catId = categoryIds.get(prod.categorySlug)
      const brId = brandIds.get(prod.brandSlug)
      const colIds = prod.collectionSlugs
        .map((s) => collectionIds.get(s))
        .filter((v): v is string => Boolean(v))

      if (!catId) {
        throw new Error(`Missing category ${prod.categorySlug} for ${prod.slug}`)
      }

      const createdProd = await payload.create({
        collection: 'products',
        overrideAccess: true,
        context: { disableRevalidate: true },
        data: {
          title: prod.title,
          slug: prod.slug,
          status: 'active',
          category: catId,
          ...(brId ? { brand: brId } : {}),
          ...(colIds.length > 0 ? { collections: colIds } : {}),
          shortDescription: prod.shortDescription,
          description: prod.description,
          hsnCode: prod.hsnCode,
          gstRate: prod.gstRate,
          warranty: '1 Year NexaStore India Doorstep Warranty',
          returnWindowDays: 14,
          productTags: prod.tags.map((tag) => ({ tag })),
          images: [
            {
              image: prodMediaId,
              alt: prod.title,
              variantSku: prod.variants[0]?.sku,
              isPrimary: true,
            },
          ],
          specs: prod.specs,
          isFeatured: prod.isFeatured,
          isNewArrival: prod.isNewArrival,
          isBestSeller: prod.isBestSeller,
          codEligible: prod.codEligible,
          seoTitle: `${prod.title} | NexaStore India`,
          seoDescription: prod.shortDescription,
          ogImage: prodMediaId,
        },
      })
      productId = String(createdProd.id)
    }

    for (const v of prod.variants) {
      const existingVar = await payload.find({
        collection: 'product-variants',
        overrideAccess: true,
        limit: 1,
        where: { sku: { equals: v.sku } },
      })
      if (!existingVar.docs[0]) {
        await payload.create({
          collection: 'product-variants',
          overrideAccess: true,
          context: { disableRevalidate: true },
          data: {
            product: productId,
            title: v.title,
            sku: v.sku,
            optionColor: v.color,
            colorHex: v.hex,
            optionEdition: v.edition,
            price: v.price,
            compareAtPrice: v.compareAt,
            costPrice: v.cost,
            stock: v.stock,
            reservedStock: 0,
            lowStockThreshold: 5,
            weightGrams: v.weight,
            image: prodMediaId,
            isActive: true,
          },
        })
      }
    }
  }

  // 10. Coupons (3)
  const audioCatId = categoryIds.get('audio-acoustics')
  const couponSeeds = [
    {
      code: 'NEXA10',
      description: '10% off orders ₹2,999 and above (max discount ₹2,500)',
      type: 'percentage' as const,
      value: 10,
      maxDiscountAmount: 2500,
      minOrderAmount: 2999,
      isActive: true,
    },
    {
      code: 'WELCOME500',
      description: 'Flat ₹500 off first studio order above ₹1,999',
      type: 'fixed' as const,
      value: 500,
      minOrderAmount: 1999,
      isActive: true,
    },
    {
      code: 'AUDIO15',
      description: '15% off Audio & Acoustics above ₹4,999 (up to ₹4,000)',
      type: 'percentage' as const,
      value: 15,
      maxDiscountAmount: 4000,
      minOrderAmount: 4999,
      applicableCategories: audioCatId ? [audioCatId] : [],
      isActive: true,
    },
  ]

  for (const c of couponSeeds) {
    const existing = await payload.find({
      collection: 'coupons',
      overrideAccess: true,
      limit: 1,
      where: { code: { equals: c.code } },
    })
    if (!existing.docs[0]) {
      await payload.create({
        collection: 'coupons',
        overrideAccess: true,
        data: c,
      })
    }
  }

  // 11. Policy & Informational Pages (5)
  const pageSeeds = [
    {
      title: 'About NexaStore',
      slug: 'about',
      pageType: 'informational' as const,
      summary:
        'Born in Indiranagar, Bengaluru, NexaStore designs and curates acoustic hardware, CNC desk instruments, and BIS-certified GaN power for India’s creators.',
      lastUpdatedLabel: 'April 2026',
      sections: [
        {
          heading: 'Material Honesty & Repairability',
          body: 'Every NexaStore object prioritizes anodized 6063 aluminum, Grade-5 titanium, and modular components that can be serviced locally at our Bengaluru studio.',
        },
        {
          heading: 'Built for Indian Power & Logistics',
          body: 'Our GaN chargers undergo BIS IS-13252 validation for voltage stability, and every parcel ships insured from Karnataka with automated CGST/SGST or IGST tax invoices.',
        },
      ],
    },
    {
      title: 'Shipping & COD Policy',
      slug: 'shipping-policy',
      pageType: 'policy' as const,
      summary: 'Pan-India insured delivery via Delhivery and BlueDart across 19,000+ pincodes.',
      lastUpdatedLabel: 'April 2026',
      sections: [
        {
          heading: 'Dispatch & Free Shipping',
          body: 'Orders placed before 2:00 PM IST ship the same business day from Bengaluru. Standard insured shipping is complimentary on orders ₹2,999 and above (₹149 otherwise).',
        },
        {
          heading: 'Cash on Delivery (COD)',
          body: 'COD is available on eligible orders between ₹499 and ₹25,000 for a ₹79 courier handling fee. Select flagship watches and remote zones require prepaid UPI, Card, or Netbanking.',
        },
      ],
    },
    {
      title: 'Returns & Warranty',
      slug: 'return-policy',
      pageType: 'policy' as const,
      summary: '14-day no-hassle doorstep reverse pickup and 1-year India engineering warranty.',
      lastUpdatedLabel: 'April 2026',
      sections: [
        {
          heading: '14-Day Return Window',
          body: 'Unopened or gently evaluated hardware in original studio packaging can be returned within 14 days of delivery directly from your Order History page.',
        },
        {
          heading: '1-Year Doorstep Warranty',
          body: 'All NexaStore electronics carry a 1-year warranty against manufacturing defects serviced through our Bengaluru desk.',
        },
      ],
    },
    {
      title: 'Privacy Policy',
      slug: 'privacy-policy',
      pageType: 'policy' as const,
      summary: 'How NexaStore handles personal contact, GSTIN, and payment metadata.',
      lastUpdatedLabel: 'April 2026',
      sections: [
        {
          heading: 'Zero Card Storage',
          body: 'NexaStore never stores raw card numbers or CVVs. All online payments use tokenized payment intents.',
        },
        {
          heading: 'Tax & Order Retention',
          body: 'GST invoice data and order records are retained strictly to fulfill statutory Indian tax compliance and warranty support.',
        },
      ],
    },
    {
      title: 'Terms of Service',
      slug: 'terms-of-service',
      pageType: 'policy' as const,
      summary: 'Conditions governing purchases, B2B GST invoicing, and warranty claims on NexaStore.',
      lastUpdatedLabel: 'April 2026',
      sections: [
        {
          heading: 'Pricing & GST Compliance',
          body: 'All listed INR prices are inclusive of applicable GST. Valid 15-digit buyer GSTINs submitted at checkout appear on your downloadable Tax Invoice for Input Tax Credit.',
        },
      ],
    },
  ]

  for (const pg of pageSeeds) {
    const existing = await payload.find({
      collection: 'pages',
      overrideAccess: true,
      limit: 1,
      where: { slug: { equals: pg.slug } },
    })
    if (!existing.docs[0]) {
      await payload.create({
        collection: 'pages',
        overrideAccess: true,
        context: { disableRevalidate: true },
        data: {
          ...pg,
          _status: 'published',
        },
      })
    }
  }

  // 12. Globals: StoreSettings & HomeContent
  await payload.updateGlobal({
    slug: 'store-settings',
    overrideAccess: true,
    context: { disableRevalidate: true },
    data: {
      storeName: 'NexaStore',
      tagline: 'Precision Tech & Modern Essentials, Curated for India.',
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
    context: { disableRevalidate: true },
    data: {
      announcementBarText:
        'Complimentary insured shipping across India on orders over ₹2,999 · Instant GST Tax Invoices · COD available up to ₹25,000',
      heroEyebrow: 'AUTUMN / WINTER 2026 EDITION',
      heroHeadline: 'Objects engineered for calm focus.',
      heroSubheadline:
        'Architectural audio, precision desk instruments, and travel-ready power designed for India’s modern creators. Delivered pan-India with GST invoicing and 14-day effortless returns.',
      heroCtaLabel: 'Explore Collection',
      heroCtaHref: '/products',
      heroSecondaryCtaLabel: 'Flagship Audio',
      heroSecondaryCtaHref: '/categories/audio-acoustics',
      heroImage: heroMediaId,
      promoEyebrow: 'LIMITED STUDIO OFFER',
      promoTitle: 'Elevate your desk ritual — save 10% on orders above ₹2,999.',
      promoBody:
        'Apply code NEXA10 at checkout for instant savings up to ₹2,500, plus complimentary Delhivery Air dispatch on qualifying orders.',
      promoCodeHighlight: 'NEXA10',
      promoCtaLabel: 'Shop Desk & Workspace',
      promoCtaHref: '/categories/desk-workspace',
      promoImage: promoMediaId,
      testimonials: [
        {
          quote:
            'The Monolith M75 feels carved from a solid ingot. Having our studio GSTIN printed directly on the invoice saved our finance team an entire email thread.',
          author: 'Rohan Kulkarni',
          city: 'Pune',
          role: 'Principal Product Designer',
          verifiedProduct: 'Monolith M75 Wireless',
        },
        {
          quote:
            'Next-day BlueDart delivery to South Delhi and zero-hiss planar clarity on the Kora Reference. Easily rivals headphones twice the price.',
          author: 'Meera Nair',
          city: 'New Delhi',
          role: 'Mastering Engineer',
          verifiedProduct: 'Kora Reference ANC',
        },
        {
          quote:
            'One VoltCraft 140W GaN brick replaced three separate laptop and camera chargers in my carry-on across Mumbai and Bengaluru flights.',
          author: 'Siddharth Menon',
          city: 'Mumbai',
          role: 'Cinematographer',
          verifiedProduct: 'VoltCraft 140W GaN Pro',
        },
      ],
      faqs: [
        {
          category: 'Payments & GST',
          question: 'Can I claim B2B GST Input Tax Credit on my order?',
          answer:
            'Yes. Enter your 15-character GSTIN during checkout. Orders shipped within Karnataka split tax into CGST + SGST; deliveries outside Karnataka automatically generate an IGST tax invoice with HSN codes.',
        },
        {
          category: 'Orders & Delivery',
          question: 'How fast is delivery from your Bengaluru warehouse?',
          answer:
            'Metro pincodes (Bengaluru, Mumbai, Delhi NCR, Hyderabad, Chennai, Pune) arrive in 2–3 business days via Standard Air or 1–2 business days via BlueDart Express.',
        },
        {
          category: 'Cash on Delivery (COD)',
          question: 'What are the eligibility limits for Cash on Delivery?',
          answer:
            'COD is available on orders between ₹499 and ₹25,000 for a ₹79 courier handling fee, except on select flagship titanium watches or remote pincodes.',
        },
        {
          category: 'Returns & Warranty',
          question: 'How do returns and warranty claims work?',
          answer:
            'You can initiate a cancellation (before dispatch) or 14-day return directly from your Order History page. Hardware is covered by a 1-year Bengaluru studio warranty.',
        },
      ],
    },
  })

  const existingGift = await payload.find({
    collection: 'gift-cards',
    overrideAccess: true,
    limit: 1,
    where: { code: { equals: 'NEXAGIFT500' } },
  })
  if (existingGift.docs.length === 0) {
    await payload.create({
      collection: 'gift-cards',
      overrideAccess: true,
      data: {
        code: 'NEXAGIFT500',
        initialBalance: 500,
        currentBalance: 500,
        senderName: 'NexaStore Studio',
        message: 'Welcome privilege ₹500 studio gift card',
        isActive: true,
      },
    })
  }

  console.log('[seed] NexaStore seed complete (12 products, 24 variants, 5 categories, 5 brands, 3 collections, 3 coupons, 5 pages, globals, gift card, and accounts).')
  if (typeof payload.db?.destroy === 'function') {
    await payload.db.destroy()
  }
  process.exit(0)
}

main().catch((err) => {
  console.error('[seed] Failed:', err)
  process.exit(1)
})
