# NexaStore India — Full-Stack Ecommerce & Operations Platform

NexaStore is an end-to-end ecommerce platform tailored for **India (`INR` / `₹`, GST & COD)** built on **Next.js 16 App Router**, **React 19**, **Payload CMS 4**, **SQLite / Drizzle**, and **Tailwind CSS v4**.

## Stack & Architecture

- **Frontend & API**: Next.js 16 (`src/app/(frontend)` & `src/app/api/*`)
- **CMS & Database**: Payload CMS 4 + SQLite (`@payloadcms/db-sqlite`) with `src/collections/*` and `src/globals/*`
- **Authentication Isolation**:
  - Storefront / Operations Dashboard users authenticate through `Users` (`app-session` HTTP-only cookie via `src/lib/app-auth.ts`)
  - Payload CMS editors authenticate separately at `/admin`
- **Server-Authoritative Commerce Engine (`src/lib/commerce/`)**:
  - `pricing.ts` — Server-computed INR quotes, coupon discounts, weight-based shipping & free-shipping thresholds, India **CGST + SGST** (intra-state) vs **IGST** (inter-state) GST engine, and pincode COD rules
  - `inventory.ts` — Time-limited stock reservations, expiry reclamation, atomic stock deduction on payment confirmation, and automatic restocking on cancel/refund
  - `orders.ts` — Idempotent checkout order creation (`NX-YYYY-XXXXXX`) & GST invoice numbering (`NX-INV-YYYY-XXXXXX`), plus retry payment flows
  - `payments.ts` & `payment-crypto.ts` — Razorpay test/live integration (with HMAC-SHA256 signature + webhook verification), Stripe webhook support, and a dev-locked interactive demo adapter (`DEMO_PAYMENTS=true && NODE_ENV !== 'production'`)
  - `email.ts` & `email-templates.ts` — Resend transactional mailer with `Idempotency-Key`, retries, persistent `audit-logs` deduplication, 8 GST/itemized HTML + plain-text templates, and dev preview endpoint (`/api/admin/dev-emails`)
  - `shipping.ts` — Carrier tracking URL builder (Delhivery, Shiprocket, BlueDart) and HMAC-signed shipping webhook reconciliation (`/api/webhooks/shipping`)

---

## Local Quickstart

```bash
pnpm install
copy .env.example .env.local
pnpm seed
pnpm dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) for the storefront, `/dashboard` for Store Operations, and `/admin` for Payload CMS.

---

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `PAYLOAD_SECRET` | Yes | Payload auth/JWT encryption secret |
| `DATABASE_URI` | Yes | SQLite file path (`file:./data/nexastore.db`) or Postgres URI |
| `NEXT_PUBLIC_SITE_URL` | Recommended | Canonical base URL for metadata, password reset links, and order CTAs |
| `DEMO_PAYMENTS` | Dev only | Set `true` in non-production for local demo checkout; keep `false` in production |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Online Payments | Server-side Razorpay order creation & signature verification |
| `RAZORPAY_WEBHOOK_SECRET` | Webhooks | Verifies `x-razorpay-signature` on `POST /api/webhooks/payments` |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Online Payments | Public key passed to Razorpay Checkout modal |
| `RESEND_API_KEY` / `EMAIL_FROM` | Email | Enables Resend delivery; omitted in dev falls back to `/api/admin/dev-emails` |
| `SHIPPING_WEBHOOK_SECRET` | Shipping Webhooks | Verifies `x-shipping-signature` on `POST /api/webhooks/shipping` |
| `ALLOW_SEARCH_INDEXING` | Production SEO | Keep `false` during staging; set `true` to allow crawlers in `robots.txt` & metadata |
| `SEED_*` | Local seed only | Credentials consumed by `pnpm seed` |

---

## Demo Accounts & RBAC Matrix

Passwords match the `SEED_*` credentials configured in your local `.env.local` when running `pnpm seed`.

| Email | Role | Access Scope |
| --- | --- | --- |
| `admin@nexastore.in` | `super_admin` | Full `/dashboard`, Store Settings, Staff Role assignment, Refunds, Audit Logs |
| `inventory@nexastore.in` | `inventory_manager` | `/dashboard`, Products/Variants, Inventory stock adjustments & movements |
| `support@nexastore.in` | `support_agent` | `/dashboard`, Orders fulfillment/tracking/returns, Customers support, Reviews moderation |
| `aarav.sharma@example.in` | `customer` | Storefront account, saved Indian addresses, wishlist, orders & GST invoices |

---

## Key API Endpoints

- **Health**: `GET /api/health`
- **Catalog & Search**: `GET /api/products`, `GET /api/products/[slug]`, `GET /api/categories`, `GET /api/collections`, `GET /api/search`, `GET /api/serviceability?pincode=...`
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`
- **Cart & Checkout**: `GET /api/cart`, `POST /api/cart/items`, `PATCH/DELETE /api/cart/items/[itemId]`, `POST/DELETE /api/cart/coupon`, `POST /api/checkout/quote`, `POST /api/checkout/orders`, `POST /api/checkout/payments/razorpay/verify`, `POST /api/checkout/payments/confirm`, `POST /api/checkout/payments/retry`, `POST /api/checkout/payments/cancel`
- **Orders & Account**: `GET /api/orders`, `GET/POST /api/orders/[orderNumber]`, `POST /api/orders/track`, `GET/PATCH /api/account/profile`, `GET/POST/PATCH/DELETE /api/account/addresses`, `GET/POST/DELETE /api/wishlist`
- **Webhooks**: `POST /api/webhooks/payments` (Razorpay / Stripe), `POST /api/webhooks/shipping` (`x-shipping-signature`)
- **Operations (`/api/admin/*`)**: `analytics`, `products`, `products/csv`, `orders`, `inventory`, `coupons`, `customers`, `reviews`, `content`, `inquiries`, `media`, `settings`, `audit-logs`, `dev-emails` (non-production only)

---

## Scripts & Verification

```bash
pnpm typecheck   # TypeScript strict check (tsc --noEmit)
pnpm test        # Vitest commerce, payment, email, shipping & RBAC suites
pnpm build       # Payload build + Next.js production compile
```

---

## Pre-Launch Production Checklist

1. Set `DEMO_PAYMENTS=false` and configure live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `NEXT_PUBLIC_RAZORPAY_KEY_ID`.
2. Set `RESEND_API_KEY` and verified sender domain in `EMAIL_FROM`.
3. Set a strong `SHIPPING_WEBHOOK_SECRET` and point courier status callbacks to `POST /api/webhooks/shipping`.
4. Set `NEXT_PUBLIC_SITE_URL` to your production HTTPS origin and flip `ALLOW_SEARCH_INDEXING=true` when ready to index.
5. Verify `/api/health` returns `status: "ok"` and confirm `pnpm typecheck`, `pnpm test`, and `pnpm build` succeed cleanly.
