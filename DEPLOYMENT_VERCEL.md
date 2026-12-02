# NexaStore India — Vercel + PostgreSQL + Cloudinary Deployment Guide

NexaStore is configured to run on **Vercel Serverless Functions**, **Managed PostgreSQL** (`@payloadcms/db-postgres` via Neon / Supabase / Vercel Postgres), and **Cloudinary** (`@payloadcms/plugin-cloud-storage`).

---

## 1. Required & Recommended Environment Variables

Add these in **Vercel Project → Settings → Environment Variables** (never commit `.env.local`, `data/`, `media/`, or API keys to Git).

### Core (Required)
| Variable | Example / Format | Notes |
| :--- | :--- | :--- |
| `DATABASE_URI` | `postgresql://user:pass@ep-xyz.aws.neon.tech/neondb?sslmode=require` | Managed PostgreSQL connection string (Neon / Supabase). |
| `PAYLOAD_SECRET` | 96-char hex string (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) | Required in production for Payload JWT signing. |
| `NEXT_PUBLIC_SITE_URL` | `https://your-project.vercel.app` | Canonical domain for SEO, emails, and redirects. |
| `NODE_ENV` | `production` | Set automatically on Vercel; enforces strict production guards. |
| `DEMO_PAYMENTS` | `false` | **Must stay `false` in production.** |
| `ALLOW_SEARCH_INDEXING` | `false` | Set `true` only when ready for Google indexing. |

### Cloud Media Storage (Required for Persistent Uploads on Vercel)
| Variable | Example / Format | Notes |
| :--- | :--- | :--- |
| `CLOUDINARY_CLOUD_NAME` | `your-cloud-name` | Enables Cloudinary adapter & disables ephemeral local `media/`. |
| `CLOUDINARY_API_KEY` | `123456789012345` | Cloudinary signed upload API key. |
| `CLOUDINARY_API_SECRET` | `...` | Keep server-only (no `NEXT_PUBLIC_` prefix). |
| `CLOUDINARY_FOLDER` | `nexastore` | Optional root folder inside Cloudinary. |

### Payments, Email, Security & Optional Integrations
| Variable | Purpose |
| :--- | :--- |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_WEBHOOK_SECRET` | Add Test keys first; point Razorpay Webhook to `https://your-project.vercel.app/api/webhooks/payments`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Transactional emails (order confirmation, GST invoices, abandoned bag recovery). |
| `CRON_SECRET` | Protects `/api/cron/*` endpoints (`Authorization: Bearer <CRON_SECRET>`). |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Recommended on Vercel serverless so rate limits persist across lambdas. |
| `REQUIRE_COD_OTP`, `COD_OTP_SECRET` | Set `REQUIRE_COD_OTP=true` with a dedicated secret for production COD verification. |

---

## 2. Database Setup & SQLite Migration Steps

### Option A: Fresh PostgreSQL Database (No existing orders/data)
1. Set `DATABASE_URI` and `CLOUDINARY_*` in your local `.env.local` (temporarily) to push schema from your machine:
   ```powershell
   pnpm db:push
   pnpm seed
   ```
   > **Warning:** Do **not** run `pnpm seed` against a database that already holds live customers or orders.

### Option B: Migrate Existing Local SQLite (`data/nexastore.db` + `media/`) to PostgreSQL + Cloudinary
1. Set your target PostgreSQL `DATABASE_URI` and `CLOUDINARY_*` credentials in `.env.local`.
2. Push the Payload schema to PostgreSQL:
   ```powershell
   pnpm db:push
   ```
3. Preview the local SQLite tables (read-only):
   ```powershell
   pnpm db:migrate-sqlite -- --dry-run
   ```
4. Execute the idempotent migration (uploads `media/` files to Cloudinary and migrates all collections/globals in dependency order):
   ```powershell
   pnpm db:migrate-sqlite
   ```
   > Existing migrated customer/staff accounts receive randomized temporary passwords during SQLite → PostgreSQL migration; reset passwords via `/forgot-password` or Payload `/admin`.

---

## 3. Deploy to Vercel

1. Verify `.env.local`, `data/`, `*.db`, and `media/` are excluded cleanly by `.gitignore` (`git status`).
2. Push code to GitHub and import the repository into Vercel (`Add New → Project`).
3. Configure the environment variables above in Vercel Project Settings.
4. Deploy! Vercel will run `pnpm build` (`payload build`) cleanly.

---

## 4. Deployment Risks & Operational Notes

- **Ephemeral Vercel Filesystem:** Local `media/` writes are disabled automatically whenever `CLOUDINARY_*` credentials are set (`disableLocalStorage: true`). Without Cloudinary credentials, uploaded files will not persist across Vercel serverless invocations.
- **Cron Schedule Limits (Hobby vs Pro):** `vercel.json` schedules daily crons (`0 2 * * *` and `0 4 * * *`) so **Vercel Hobby** deployments succeed. For 15-minute stock reservation releases or hourly abandoned-cart emails, upgrade to Vercel Pro or call `/api/cron/release-reservations` and `/api/cron/abandoned-carts` from an external scheduler with `Authorization: Bearer <CRON_SECRET>`.
- **Serverless Connection Pooling:** Configure your **Neon / Supabase pooled connection string** (`-pooler` / PgBouncer transaction pool) as `DATABASE_URI` and keep `PG_POOL_MAX=10` (or lower) so serverless spikes don't exhaust Postgres connection limits.
- **In-Memory Rate Limiter:** Configure `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` in production; otherwise rate limits fall back per-serverless-instance.
- **Razorpay Live Switch:** Always test Checkout, Webhook (`payment.captured`), Duplicate-Webhook idempotency, Refunds, and Inventory commit/release in Test Mode before switching to Live Keys.
