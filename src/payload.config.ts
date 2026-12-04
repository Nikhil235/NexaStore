import path from 'path'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import { en as adminLanguage } from '@payloadcms/translations/languages/en'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { cloudinaryAdapter, isCloudinaryConfigured } from './lib/storage/cloudinary-adapter'
import { Admins } from './collections/Admins'
import { Media } from './collections/Media'
import { Folders } from './collections/Folders'
import { Tags } from './collections/Tags'
import { Users } from './collections/Users'
import { Brands } from './collections/Brands'
import { Categories } from './collections/Categories'
import { Collections } from './collections/Collections'
import { Products } from './collections/Products'
import { ProductVariants } from './collections/ProductVariants'
import { Carts } from './collections/Carts'
import { StockReservations } from './collections/StockReservations'
import { Coupons } from './collections/Coupons'
import { Orders } from './collections/Orders'
import { Payments } from './collections/Payments'
import { InventoryMovements } from './collections/InventoryMovements'
import { Reviews } from './collections/Reviews'
import { NewsletterSubscribers } from './collections/NewsletterSubscribers'
import { ContactInquiries } from './collections/ContactInquiries'
import { Pages } from './collections/Pages'
import { AuditLogs } from './collections/AuditLogs'
import { WebhookEvents } from './collections/WebhookEvents'
import { StockAlerts } from './collections/StockAlerts'
import { ProductQuestions } from './collections/ProductQuestions'
import { GiftCards } from './collections/GiftCards'
import { StoreSettings } from './globals/StoreSettings'
import { HomeContent } from './globals/HomeContent'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const payloadSecret = process.env.PAYLOAD_SECRET
if (!payloadSecret && process.env.NODE_ENV === 'production') {
  throw new Error('PAYLOAD_SECRET environment variable is required in production')
}

const isDbPush = process.env.PAYLOAD_DB_PUSH === 'true'
const pgUriCandidates = isDbPush
  ? [
      process.env.POSTGRES_URL_NON_POOLING,
      process.env.DATABASE_URI,
      process.env.POSTGRES_URL,
      process.env.DATABASE_URL,
    ]
  : [
      process.env.DATABASE_URI,
      process.env.POSTGRES_URL,
      process.env.DATABASE_URL,
      process.env.POSTGRES_URL_NON_POOLING,
    ]
const databaseUri =
  pgUriCandidates.map((v) => v?.trim() || '').find((v) => /^postgres(ql)?:\/\//i.test(v)) || ''
const isPostgresUri = Boolean(databaseUri)
const isRemotePostgres = isPostgresUri && !/localhost|127\.0\.0\.1/i.test(databaseUri)

function normalizePgConnectionString(uri: string): string {
  try {
    const parsed = new URL(uri)
    parsed.searchParams.delete('sslmode')
    parsed.searchParams.delete('supa')
    return parsed.toString()
  } catch {
    return uri
  }
}

const cloudinaryEnabled = isCloudinaryConfigured()
const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim() || ''
const vercelBlobEnabled = !cloudinaryEnabled && Boolean(blobToken)

export default buildConfig({
  secret: payloadSecret || 'local-dev-payload-secret-set-env-local',
  editor: lexicalEditor(),
  // PostgreSQL adapter with UUID primary keys (compatible with Neon / Supabase / Vercel Postgres)
  db: postgresAdapter({
    idType: 'uuid',
    pool: {
      connectionString: isPostgresUri
        ? isRemotePostgres
          ? normalizePgConnectionString(databaseUri)
          : databaseUri
        : undefined,
      ssl: isRemotePostgres ? { rejectUnauthorized: false } : undefined,
      max: isDbPush ? 4 : Number(process.env.PG_POOL_MAX || 8),
      idleTimeoutMillis: isDbPush ? 30_000 : 10_000,
      connectionTimeoutMillis: isDbPush ? 60_000 : 15_000,
      allowExitOnIdle: true,
    },
    push: isDbPush,
  }),
  admin: {
    user: Admins.slug,
    dashboard: {
      widgets: [],
      defaultLayout: [
        { widgetSlug: 'activity', width: 'full' },
        { widgetSlug: 'collections', width: 'full' },
      ],
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  i18n: {
    fallbackLanguage: 'en',
    supportedLanguages: { en: adminLanguage },
  },
  collections: [
    Admins,
    Media,
    Folders,
    Tags,
    Users,
    Brands,
    Categories,
    Collections,
    Products,
    ProductVariants,
    Carts,
    StockReservations,
    Coupons,
    Orders,
    Payments,
    InventoryMovements,
    Reviews,
    NewsletterSubscribers,
    ContactInquiries,
    Pages,
    AuditLogs,
    WebhookEvents,
    StockAlerts,
    ProductQuestions,
    GiftCards,
  ],
  globals: [StoreSettings, HomeContent],
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  localization: {
    locales: [{ code: 'en', label: 'English' }],
    fallback: true,
    defaultLocale: 'en',
  },
  storage: vercelBlobEnabled
    ? [
        vercelBlobStorage({
          enabled: true,
          collections: {
            media: {
              disablePayloadAccessControl: true,
            },
          },
          token: blobToken,
        }),
      ]
    : [],
  plugins: [
    mcpPlugin({}),
    ...(cloudinaryEnabled
      ? [
          cloudStoragePlugin({
            collections: {
              media: {
                adapter: cloudinaryAdapter({
                  cloudName: process.env.CLOUDINARY_CLOUD_NAME!.trim(),
                  apiKey: process.env.CLOUDINARY_API_KEY!.trim(),
                  apiSecret: process.env.CLOUDINARY_API_SECRET!.trim(),
                  folder: process.env.CLOUDINARY_FOLDER?.trim() || 'nexastore',
                }),
                disableLocalStorage: true,
                disablePayloadAccessControl: true,
              },
            },
          }),
        ]
      : []),
  ],
})
