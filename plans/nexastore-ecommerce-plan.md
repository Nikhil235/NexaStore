# NexaStore — Production Ecommerce Platform Plan

## 1. Product Summary & Confirmed Decisions

**NexaStore** is a full-stack ecommerce platform built on the connected **Next.js 16 App Router + React 19 + Payload CMS 4 (`@payloadcms/figma`) + Tailwind CSS v4** stack.

### Confirmed Customizations
- **Store Name & Vertical**: **NexaStore** — Modern Tech & Lifestyle Essentials (curated audio, wearables, desk & workspace, power & charging, and everyday carry).
- **Market, Currency & Tax**: **India — INR (`₹`)** with Indian number formatting (`₹12,999`), GST-ready orders and printable GST tax invoices (Store GSTIN, optional buyer B2B GSTIN, HSN codes, intra-state **CGST + SGST** vs. inter-state **IGST**, sequential invoice numbers), Indian address fields (6-digit pincode, state/UT, landmark, `+91` phone), and configurable **Cash on Delivery (COD)** eligibility rules and fee.
- **Brand & Visual Direction**: **Editorial Minimal Luxury** — warm alabaster canvas (`#FAF9F6`), stone surfaces (`#F2EFEA`), obsidian ink (`#111110`), subtle bronze/terracotta accent (`#B45309`) & sage verified/in-stock badges (`#1E6B45`), paired with a toggleable Obsidian Dark Mode (`#0E0E0D`), `Instrument Serif` display typography, `Plus Jakarta Sans` UI copy, `JetBrains Mono` for prices/SKUs/HSN/order IDs, and custom-generated studio product/editorial photography managed inside Payload `Media`.
- **Authentication & Payments**:
  - **Customer & Staff Auth**: Payload-native email/password authentication via a dedicated `Users` collection (`createAppAuth('users')` with isolated HTTP-only `app-session` cookie), completely separated from Payload `/admin` Figma SSO (`Admins`).
  - **Payments**: Server-side pluggable gateway layer supporting **UPI**, **Cards**, **Netbanking**, and **COD**. Ships with a clearly marked **Interactive Test Payment Adapter** + verifiable webhook simulator so checkout works end-to-end immediately with zero external keys, alongside production-ready **Razorpay** and **Stripe India** server integration code that activates automatically when environment variables are added.
- **Admin Experience**: Both a custom **Role-Based Store Operations Dashboard (`/dashboard`)** (KPIs, Recharts analytics, order fulfillment/tracking/refunds, GST invoices, inventory adjustments, coupons, customer management, review moderation, CSV import/export, audit logs) and **Payload CMS (`/admin`)** sharing the same collections and globals.

---

## 2. Architecture & Platform Mapping

Because this project runs on Figma Make's managed **Next.js 16 + Payload CMS 4** runtime (`@payloadcms/figma`), we keep all platform-owned internals intact and map the commerce architecture cleanly:

- **No external database/ORM boilerplate**: Payload (`buildFigmaConfig()` in `src/payload.config.ts`) owns durable PostgreSQL persistence, schema management, relations, and cloud media storage. Do not install Prisma, DB adapters, Redis, or custom password/session libraries, and do not modify `src/app/(payload)/`.
- **Strict Server-Side Commerce Authority (`src/lib/commerce/`)**:
  - Client payloads only send `variantId`, `quantity`, `couponCode`, `shippingMethod`, `paymentMethod`, and address fields.
  - All prices, compare-at discounts, coupon eligibility, CGST/SGST/IGST splits, shipping fees, COD eligibility/fees, stock reservations, and grand totals are computed exclusively on the server from live Payload records.
- **Image & Media Pipeline**:
  - All product, category, collection, and hero images are stored in Payload's `Media` upload collection (seeded via Payload CLI uploads from generated high-res studio assets) with `upload.modifyResponseHeaders` setting `Cache-Control: public, max-age=3600, s-maxage=3600`.
  - All storefront images render through `next/image` using `media.url` and the project's existing `figma-image-loader.ts` (no raw `<img>` tags, no `/media/[id]` proxies, no `images.remotePatterns`).
- **Consistent API Envelope (`src/lib/api-response.ts`)**:
  - Every custom route under `src/app/api/**` returns:
    ```json
    {
      "success": true,
      "data": {},
      "error": null,
      "meta": { "page": 1, "limit": 20, "total": 100 }
    }
    ```
  - All user input validated and sanitized with `zod`; all user-scoped Payload Local API calls pass `overrideAccess: false` and the authenticated `user`.
- **Dependencies to Install (`pnpm add`)**:
  - `zod`, `react-hook-form`, `@hookform/resolvers`, `lucide-react`, `recharts`, `sonner`
  - Dev/test: `vitest`, `@vitejs/plugin-react` (or pure Node Vitest for commerce logic tests)

---

## 3. Data Model (Payload Collections & Globals)

### Preserved Built-In Collections
- **`Admins` (`admins`)**: Platform Figma SSO `/admin` editors (unchanged auth contract).
- **`Media` (`media`)**: Upload collection (`alt`, `folders`, `tags`) updated with public `Cache-Control` response headers and `afterChange`/`afterDelete` cache invalidation hooks.
- **`Folders` (`folders`)** & **`Tags` (`tags`)**: Preserved for media organization.

### New Collections (18 domain collections, organized into Admin Sidebar groups)

#### Group: `Catalog`
1. **`Brands` (`brands`)**
   - Fields: `name` (`useAsTitle`), `slug` (`type: 'slug'`, `useAsSlug: 'name'`), `description`, `logo` (`upload` -> `media`), `isActive` (`checkbox`, default `true`).
   - Access: Public read (`isActive: true`); Staff/Admins write.
2. **`Categories` (`categories`)**
   - Fields: `name` (`useAsTitle`), `slug` (`useAsSlug: 'name'`), `parent` (`relationship` -> `categories`), `description`, `image` (`upload` -> `media`), `isActive`, `seoTitle`, `seoDescription`. `orderable: true`.
   - Access: Public read (`isActive: true`); Staff/Admins write. Cached + revalidation hooks.
3. **`Collections` (`collections`)**
   - Fields: `name` (`useAsTitle`), `slug` (`useAsSlug: 'name'`), `tagline`, `description`, `image` (`upload` -> `media`), `isFeatured`, `isActive`, `seoTitle`, `seoDescription`. `orderable: true`.
   - Access: Public read (`isActive: true`); Staff/Admins write. Cached + revalidation hooks.
4. **`Products` (`products`)** — Domain lifecycle (`status: draft | active | archived`, no editorial `_status`)
   - Fields: `title` (`useAsTitle`), `slug` (`useAsSlug: 'title'`), `shortDescription`, `description` (`textarea` / structured copy), `brand` (`relationship` -> `brands`), `category` (`relationship` -> `categories`, required), `collections` (`relationship` `hasMany` -> `collections`), `productTags` (`text` array), `hsnCode` (`text`, required, default `'8518'`), `gstRate` (`select`: `0 | 5 | 12 | 18 | 28`, default `'18'`), `status` (`select`: `draft | active | archived`, indexed), `isFeatured`, `isNewArrival`, `isBestSeller`, `codEligible` (`checkbox`, default `true`), `basePrice` (`number`, INR, indexed, synced from variants), `compareAtPrice` (`number`, INR), `totalStock` (`number`, synced from active variants), `averageRating` (`number`, default `0`), `reviewCount` (`number`, default `0`), `warranty` (`text`), `returnWindowDays` (`number`, default `14`), `images` (array: `image` upload -> `media`, `alt`, `variantSku`, `isPrimary`), `specs` (array: `label`, `value`), `seoTitle`, `seoDescription`, `ogImage` (`upload` -> `media`).
   - Access: Public read `{ status: { equals: 'active' } }`; Staff (`super_admin`, `admin`, `inventory_manager`) & CMS Admins read/write.
   - Hooks: `afterChange` / `afterDelete` invalidate `products-list`, `product:${doc.slug}`, `product:${previousDoc?.slug}`, and affected category/collection tags.
5. **`ProductVariants` (`product-variants`)**
   - Fields: `product` (`relationship` -> `products`, required, indexed), `title` (`useAsTitle`, e.g. `"Obsidian Black / 256GB"`), `sku` (`text`, required, unique, indexed), `optionColor` (`text`), `colorHex` (`text`), `optionEdition` (`text`, size/capacity/edition), `price` (`number`, INR, required, min `0`), `compareAtPrice` (`number`), `costPrice` (`number`, field-level `read` restricted to staff/admins), `stock` (`number`, min `0`, required), `reservedStock` (`number`, min `0`, default `0`), `lowStockThreshold` (`number`, default `5`), `weightGrams` (`number`, default `350`), `barcode` (`text`), `image` (`upload` -> `media`), `isActive` (`checkbox`, default `true`).
   - Hooks: `afterChange` / `afterDelete` sync parent product's `basePrice`, `compareAtPrice`, and `totalStock` (guarded by `context.skipProductSync`, passing `req` for atomicity) and revalidate product tags.
   - Access: Public read (`isActive: true`, `costPrice` hidden); Staff (`super_admin`, `admin`, `inventory_manager`) write.

#### Group: `Commerce`
6. **`Carts` (`carts`)**
   - Fields: `user` (`relationship` -> `users`, optional, indexed), `sessionId` (`text`, indexed), `currency` (`text`, default `'INR'`), `couponCode` (`text`), `status` (`active | converted | abandoned`), `items` (array: `product` rel, `variant` rel, `quantity` number min 1, `unitPriceSnapshot` number).
   - Access: Owner (`user === req.user.id`) or staff; guest carts accessed exclusively via server routes validating an HTTP-only `nx-cart-session` cookie.
7. **`StockReservations` (`stock-reservations`)**
   - Fields: `reservationKey` (`text`, unique, indexed), `variant` (`relationship` -> `product-variants`, required, indexed), `cart` (`relationship` -> `carts`), `order` (`relationship` -> `orders`), `quantity` (`number`, min `1`), `status` (`active | committed | released | expired`, indexed), `expiresAt` (`date`, required, indexed).
   - Access: Staff/server only (no public access).
8. **`Orders` (`orders`)**
   - Fields: `orderNumber` (`useAsTitle`, unique, indexed, e.g. `NX-2026-000101`), `invoiceNumber` (`text`, unique, indexed, e.g. `NX-INV-2026-000101`), `idempotencyKey` (`text`, unique, indexed), `user` (`relationship` -> `users`, optional, indexed), `email` (`email`, required, indexed), `phone` (`text`, required), `buyerGstin` (`text`), `status` (`pending_payment | confirmed | processing | shipped | delivered | cancelled | return_requested | refunded`, indexed), `paymentStatus` (`pending | authorized | paid | cod_pending | cod_collected | failed | partially_refunded | refunded`), `fulfillmentStatus` (`unfulfilled | packed | shipped | out_for_delivery | delivered | returned`), `paymentMethod` (`upi | card | netbanking | cod`), `shippingMethod` (`standard | express`), `currency` (`text`, default `'INR'`), `subtotal`, `discountTotal`, `couponCode`, `taxableAmount`, `gstType` (`intra_state | inter_state`), `cgstTotal`, `sgstTotal`, `igstTotal`, `taxTotal`, `shippingTotal`, `codFee`, `grandTotal`, `shippingAddress` (group: `fullName`, `phone`, `line1`, `line2`, `landmark`, `city`, `state`, `pincode`, `country`), `billingAddress` (group), `items` (array: `product`, `variant`, `titleSnapshot`, `variantTitleSnapshot`, `sku`, `hsnCode`, `gstRate`, `quantity`, `unitPriceSnapshot`, `discountAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `taxAmount`, `lineTotal`, `imageUrlSnapshot`), `shipment` (group: `carrier`, `trackingNumber`, `trackingUrl`, `shippedAt`, `estimatedDelivery`, `deliveredAt`), `returnRequest` (group: `status`, `reason`, `requestedAt`, `resolutionNote`), `placedAt` (`date`, indexed).
   - Access: Authenticated customer reads own orders (`user === req.user.id`); Staff (`super_admin`, `admin`, `support_agent`, `inventory_manager`) read/update per role; public anonymous read is `false` (guest tracking goes through rate-limited `POST /api/orders/track` matching both `orderNumber` and `email`).
9. **`Payments` (`payments`)**
   - Fields: `order` (`relationship` -> `orders`, required, indexed), `provider` (`demo_gateway | stripe | razorpay | cod`), `method` (`upi | card | netbanking | cod`), `providerPaymentIntentId` (`text`, indexed), `amount` (`number`), `refundedAmount` (`number`, default `0`), `currency` (`text`, default `'INR'`), `status` (`created | pending | succeeded | failed | cancelled | refunded | partially_refunded`), `failureReason` (`text`), `metadata` (`json`). Never stores raw card data.
   - Access: Staff read/write; customers read via server-scoped order detail API only.
10. **`Coupons` (`coupons`)**
    - Fields: `code` (`useAsTitle`, uppercase, unique, indexed), `description`, `type` (`percentage | fixed`), `value` (`number`), `maxDiscountAmount` (`number`), `minOrderAmount` (`number`, default `0`), `maxUses` (`number`), `usedCount` (`number`, default `0`), `startsAt` (`date`), `expiresAt` (`date`), `isActive` (`checkbox`, default `true`), `applicableCategories` (`relationship` `hasMany` -> `categories`), `applicableProducts` (`relationship` `hasMany` -> `products`).
    - Access: Staff (`super_admin`, `admin`) CRUD; public read `false` (validated strictly via server API).
11. **`InventoryMovements` (`inventory-movements`)** — Append-only ledger
    - Fields: `variant` (`relationship` -> `product-variants`, required, indexed), `product` (`relationship` -> `products`), `changeQuantity` (`number`), `previousStock` (`number`), `newStock` (`number`), `reason` (`initial_seed | manual_adjustment | checkout_reservation | reservation_release | order_paid | order_cancelled | refund_restock`), `referenceId` (`text`), `note` (`text`), `createdBy` (`relationship` -> `users`).
    - Access: Staff (`super_admin`, `admin`, `inventory_manager`) read/create; `update: () => false`, `delete: () => false`.

#### Group: `Customers & Engagement`
12. **`Users` (`users`)** — App-level auth (`auth: true`, NEVER set as `admin.user`)
    - Fields: `name` (`text`, required, `useAsTitle`), `phone` (`text`), `role` (`select`: `customer | super_admin | admin | inventory_manager | support_agent`, default `'customer'`, `saveToJWT: true`, field-level `create`/`update` restricted to `super_admin` and CMS `admins`), `status` (`select`: `active | blocked`, default `'active'`, field-level `update` restricted to staff/admins), `emailVerified` (`checkbox`, default `false`), `gstin` (`text`), `addresses` (array: `label`, `fullName`, `phone`, `line1`, `line2`, `landmark`, `city`, `state`, `pincode`, `country`, `isDefaultShipping`, `isDefaultBilling`), `wishlist` (`relationship` `hasMany` -> `products`).
    - Access: Self read/update (excluding `role`/`status`); Staff (`super_admin`, `admin`, `support_agent`) read/manage per RBAC; signup handled through server `/api/auth/register` forcing `role: 'customer'`.
13. **`Reviews` (`reviews`)**
    - Fields: `product` (`relationship` -> `products`, required, indexed), `user` (`relationship` -> `users`, required), `authorName` (`text`, required), `rating` (`number`, min `1`, max `5`, required), `title` (`text`, required, `useAsTitle`), `body` (`textarea`, required), `isVerifiedPurchase` (`checkbox`, field-level `create`/`update` restricted to server/staff), `status` (`pending | approved | rejected`, default `'pending'`, field-level `update` restricted to staff).
    - Hooks: `afterChange` / `afterDelete` recompute parent product `averageRating` & `reviewCount` and revalidate product cache tags.
    - Access: Public reads only `{ status: { equals: 'approved' } }`; signed-in customers create (owner & `isVerifiedPurchase` forced server-side); staff moderates.
14. **`NewsletterSubscribers` (`newsletter-subscribers`)**
    - Fields: `email` (`email`, unique, required, `useAsTitle`), `source` (`text`), `isSubscribed` (`checkbox`, default `true`).
    - Access: Narrow anonymous `create: () => true`; staff-only read/update/delete.
15. **`ContactInquiries` (`contact-inquiries`)**
    - Fields: `name`, `email`, `phone`, `subject` (`useAsTitle`), `orderNumber`, `message`, `status` (`open | in_progress | resolved`).
    - Access: Narrow anonymous `create: () => true`; staff-only read/update/delete.

#### Group: `Content`
16. **`Pages` (`pages`)** — Editorial CMS lifecycle (`versions: { drafts: true }`)
    - Fields: `title` (`useAsTitle`), `slug` (`useAsSlug: 'title'`), `pageType` (`policy | informational`), `summary`, `sections` (array: `heading`, `body`), `lastUpdatedLabel`, `seoTitle`, `seoDescription`.
    - Access: Public reads published (`_status === 'published'`); CMS Admins & Staff write. Cached + revalidation hooks.

#### Group: `System & Logs`
17. **`AuditLogs` (`audit-logs`)** — Append-only
    - Fields: `actor` (`relationship` -> `users`), `actorEmail`, `actorRole`, `action` (`useAsTitle`), `entityType`, `entityId`, `summary`, `before` (`json`), `after` (`json`).
    - Access: `super_admin` & `admin` read-only; immutable.
18. **`WebhookEvents` (`webhook-events`)** — Append-only idempotency log
    - Fields: `provider`, `eventId` (unique, indexed, `useAsTitle`), `type`, `status` (`received | processed | failed | ignored`), `payload` (`json`), `errorMessage`, `processedAt` (`date`).
    - Access: `super_admin` & `admin` read-only.

### New Globals (2)
1. **`StoreSettings` (`store-settings`)**: Store identity (`NexaStore`, support email/phone), Warehouse origin (`Bengaluru`, `Karnataka`, GSTIN `29AABCN4821K1Z5`), Currency (`INR` / `₹`), Tax defaults (`18%`), Shipping rates (`Standard ₹149`, `Express ₹349`, Free shipping over `₹2,999`), COD config (`enabled: true`, `fee: ₹79`, `min: ₹499`, `max: ₹25,000`), Checkout config (`reservationTtlMinutes: 15`, `allowGuestCheckout: true`, `restoreInventoryOnRefund: true`).
2. **`HomeContent` (`home-content`)**: Announcement bar text, Hero eyebrow/headline/subheadline/CTAs/heroImage (`media`), Promo campaign banner (eyebrow, title, body, highlight coupon code, image `media`, CTA), Curated testimonials array, Categorized FAQs array.

---

## 4. Route Lifecycle, Caching & Revalidation Plan

To keep public catalog and editorial routes fast and verified as static/ISR (never accidentally forced `ƒ (Dynamic)` by reading cookies in the root layout), `src/app/(frontend)/layout.tsx` remains **cookie-free**: it loads cached `StoreSettings` + navigation categories via `unstable_cache`, and mounts a client `<StorefrontProvider>` that hydrates auth state, persistent cart count, and wishlist count from `/api/auth/me`, `/api/cart`, and `/api/wishlist`.

| Route | Lifecycle | Cache Tags / Invalidation Strategy |
| --- | --- | --- |
| `/` | Cached / ISR | `unstable_cache` tags: `homepage-content`, `store-settings`, `categories-list`, `collections-list`, `products-list`, `media`. Invalidated via `afterChange`/`afterDelete` hooks calling `revalidateTag(tag, { expire: 0 })` + `revalidatePath('/')`. |
| `/products` | Cached / ISR + Client/API filtering | Initial catalog & facet shell cached (`products-list`, `categories-list`, `brands-list`, `collections-list`). Live multi-facet filters, search, sort & pagination query `/api/products` and sync URL params. |
| `/products/[slug]` | Cached / ISR (`generateStaticParams`) | Tags: `product:${slug}`, `products-list`, `reviews:${productId}`, `store-settings`, `media`. Invalidates `previousDoc.slug` and `doc.slug` on slug rename, variant change, review approval, or media replacement. |
| `/categories/[slug]` | Cached / ISR (`generateStaticParams`) | Tags: `category:${slug}`, `categories-list`, `products-list`, `media`. |
| `/collections/[slug]` | Cached / ISR (`generateStaticParams`) | Tags: `collection:${slug}`, `collections-list`, `products-list`, `media`. |
| `/about`, `/contact`, `/faq` | Cached / Static | Tags: `page:about`, `homepage-content`, `store-settings`. |
| `/policies/[slug]` | Cached / ISR (`generateStaticParams`) | Tags: `page:${slug}`, `pages-list`. Covers `privacy-policy`, `terms-of-service`, `shipping-policy`, `return-policy`. |
| `/orders/track`, `/login`, `/register`, `/forgot-password` | Static Shell | Interactive client forms posting to `/api/orders/track` and `/api/auth/*`. |
| `/cart`, `/checkout`, `/order-confirmation/[orderNumber]` | Dynamic (`force-dynamic`) | Request-time server & API state (session cart, live stock reservations, GST & COD rules, payment status). |
| `/account/*` (`profile`, `addresses`, `orders`, `orders/[orderNumber]`, `wishlist`) | Dynamic (`force-dynamic`) | Protected by `getCurrentUser()` (`createAppAuth('users')`); unauthenticated users redirected to `/login`. |
| `/dashboard/*` (`overview`, `products`, `orders`, `inventory`, `discounts`, `customers`, `reviews`, `content`, `settings`, `audit-logs`) | Dynamic (`force-dynamic`) | Protected by `getCurrentUser()` + RBAC role matrix (`super_admin`, `admin`, `inventory_manager`, `support_agent`). |
| `/sitemap.xml`, `/robots.txt` | Generated Metadata Routes | Built from published/active Payload products, categories, collections, and pages. |

---

## 5. Business Rules, Security & India GST/COD Engine

### Server-Side Commerce & GST Engine (`src/lib/commerce/`)
- **GST Breakdown**:
  - Compare shipping address `state` against `StoreSettings.warehouseState` (`Karnataka`).
  - **Intra-state (Karnataka)**: Split each item's GST equally into **CGST (half)** + **SGST (half)** using the product's configured `gstRate` (`0% | 5% | 12% | 18% | 28%`) and `hsnCode`.
  - **Inter-state (all other Indian states/UTs)**: Apply full **IGST**.
  - Prices display cleanly in INR with clear tax-inclusive / GST breakdown on checkout and printable GST Tax Invoice (`NX-INV-2026-XXXXXX`) including Store GSTIN, Buyer GSTIN (if provided), HSN summary table, and tax totals.
- **Shipping & COD Rules**:
  - Shipping fee calculated server-side by shipping method (`Standard ₹149`, `Express ₹349`), cart weight, and free-shipping threshold (`₹2,999` makes Standard shipping free).
  - Pincode serviceability check validates 6-digit Indian pincodes (`^[1-9][0-9]{5}$`) and computes regional delivery ETA (Metro 2-3 days vs. Rest of India 4-6 days; Express 1-2 days).
  - COD eligibility requires: `StoreSettings.codEnabled === true`, every item in cart has `codEligible === true`, and order total within `[codMinOrder, codMaxOrder]` (`₹499`–`₹25,000`). Applies configurable `codFee` (`₹79`).
- **Coupons**: Single active coupon per cart/order; validates `isActive`, `startsAt`/`expiresAt`, `usedCount < maxUses`, `subtotal >= minOrderAmount`, and product/category restrictions; supports fixed INR or percentage with optional `maxDiscountAmount`.
- **Optimistic Inventory Reservation & Idempotency**:
  - Before checkout/cart availability checks, expire stale reservations (`status === 'active' && expiresAt < now`) and decrement `reservedStock` atomically.
  - Available stock is `variant.stock - variant.reservedStock`; cart additions and quantity updates are capped at available stock.
  - `POST /api/checkout/orders` requires an `Idempotency-Key` header/body token: repeated requests return the existing order instead of duplicating it.
  - Order creation reserves stock in `StockReservations` (`expiresAt = now + 15m`), increments `reservedStock`, writes a `checkout_reservation` movement, and creates the `Orders` + `Payments` records.
  - **On Payment Success (or COD confirmation)**: Marks order `confirmed` (and `paid` for prepaid / `cod_pending` for COD), commits reservation, decrements `stock` & `reservedStock`, increments coupon `usedCount`, marks cart `converted`, records `order_paid` movement, and dispatches confirmation email (Resend when configured, logged fallback otherwise).
  - **On Payment Failure**: Keeps order in `pending_payment` / payment `failed`, releases reserved stock on expiry or cancellation, and allows customer retry from the confirmation/order page without recreating the order.
  - **On Refund / Cancellation**: Updates payment & order status, restores `stock` if `StoreSettings.restoreInventoryOnRefund` is enabled, logs `refund_restock` / `order_cancelled` movement, and writes an `AuditLogs` entry.

### Security & Access Control
- **Auth Isolation**: `src/lib/app-auth.ts` implements `createAppAuth('users')` reading ONLY the HTTP-only `app-session` cookie (`Authorization: JWT <token>`), verifying `user.collection === 'users'` and `user.status === 'active'`. Never passes ambient `headers()`/`cookie` headers so CMS `/admin` and storefront sessions remain completely independent.
- **RBAC Matrix** (`src/lib/commerce/rbac.ts`):
  - `super_admin`: All dashboard modules + Store Settings + Staff Role edits + Refunds + Audit Logs.
  - `admin`: Analytics, Products, Orders/Refunds, Inventory, Discounts, Customers, Reviews, Content, Audit Logs (read).
  - `inventory_manager`: Dashboard inventory KPIs, Products stock/variants, Inventory adjustments & movements.
  - `support_agent`: Orders (fulfillment/tracking/returns), Customers (read/support), Reviews moderation.
  - `customer`: Storefront account, addresses, wishlist, own orders, verified reviews only.
- **Rate Limiting (`src/lib/commerce/rate-limit.ts`)**: Applied to `/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/checkout/*`, `/api/orders/track`, `/api/search`, and `/api/contact`.
- **Next.js 16 Proxy (`src/proxy.ts`)**: Sets security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, and safe preview-compatible CSP) and optimistic auth redirects for `/account/*` and `/dashboard/*` (always enforced authoritatively on the server).
- **Webhooks (`/api/webhooks/payments`)**: Supports verified Stripe (`Stripe-Signature`), Razorpay (`X-Razorpay-Signature`), and built-in test gateway events, deduplicated via `WebhookEvents.eventId` so replayed webhooks are safely idempotent.

---

## 6. API Endpoints Map

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/refresh`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/verify-email`
- **Catalog & Search**: `GET /api/products`, `GET /api/products/[slug]`, `GET /api/categories`, `GET /api/collections`, `GET /api/search` (instant typo-tolerant product + category suggestions), `GET /api/serviceability?pincode=560001`
- **Cart**: `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/[itemId]`, `DELETE /api/cart/items/[itemId]`, `DELETE /api/cart`, `POST /api/cart/coupon`, `DELETE /api/cart/coupon`
- **Checkout & Payments**: `POST /api/checkout/quote` (server-side GST, shipping, COD, discount breakdown), `POST /api/checkout/orders` (idempotent order + reservation + payment intent creation), `POST /api/checkout/payments/confirm` (complete/fail/retry test or gateway payment), `POST /api/webhooks/payments`
- **Orders, Account & Engagement**: `GET /api/orders`, `GET /api/orders/[orderNumber]`, `POST /api/orders/[orderNumber]/return`, `POST /api/orders/track`, `GET/PATCH /api/account/profile`, `GET/POST/PATCH/DELETE /api/account/addresses`, `GET/POST/DELETE /api/wishlist`, `GET/POST /api/reviews`, `POST /api/newsletter`, `POST /api/contact`
- **Admin Operations (`/api/admin/**` — RBAC protected + audit logged)**:
  - `GET /api/admin/analytics`
  - `GET/POST /api/admin/products`, `PATCH/DELETE /api/admin/products/[id]`, `POST /api/admin/products/csv` (import/export)
  - `GET/PATCH /api/admin/orders/[id]` (fulfillment status, tracking number, cancel, refund with optional restock)
  - `GET/POST /api/admin/inventory` (stock levels, low-stock filter, stock adjustments + movement history)
  - `GET/POST/PATCH/DELETE /api/admin/coupons`
  - `GET/PATCH /api/admin/customers` (list, order summary, block/unblock, super_admin role change)
  - `GET/PATCH /api/admin/reviews` (approve/reject moderation)
  - `GET/PATCH /api/admin/settings` & `GET/PATCH /api/admin/content`
  - `GET /api/admin/audit-logs`

---

## 7. Folder Structure

```txt
src/
├── proxy.ts                               # Next.js 16 security headers & optimistic route guards
├── payload.config.ts                      # buildFigmaConfig() registering all collections & globals
├── payload-types.ts                       # Auto-generated by Payload (never edited manually)
├── access/
│   └── roles.ts                           # Shared Payload & RBAC access helpers
├── hooks/
│   ├── revalidate.ts                      # Tag + path revalidation hooks (afterChange/afterDelete)
│   └── sync-product-metrics.ts            # Sync variant price/stock & review ratings onto Products
├── collections/                           # 18 NexaStore collections + preserved Admins/Media/Folders/Tags
├── globals/
│   ├── StoreSettings.ts
│   └── HomeContent.ts
├── lib/
│   ├── payload.ts                         # Existing findBySlug / findByField (enhanced with optional user)
│   ├── app-auth.ts                        # Isolated createAppAuth('users') via app-session cookie
│   ├── api-response.ts                    # Standard { success, data, error, meta } helpers
│   ├── validation/                        # Shared Zod schemas (auth, checkout, address, admin, reviews)
│   └── commerce/
│       ├── cache.ts                       # unstable_cache catalog/editorial readers + tag registry
│       ├── pricing.ts                     # INR formatter, GST CGST/SGST/IGST engine, shipping, COD, coupons
│       ├── inventory.ts                   # Stock reservations, TTL expiration, atomic deduction/restock
│       ├── orders.ts                      # Idempotent order creation, NX- order/invoice numbering, state transitions
│       ├── payments.ts                    # Pluggable Demo / Razorpay / Stripe adapter + signature verify
│       ├── search.ts                      # Typo-tolerant product & category search + suggestions
│       ├── email.ts                       # Resend adapter + dev/logged fallback
│       ├── rate-limit.ts                  # Sliding-window endpoint rate limiter
│       ├── rbac.ts                        # Staff role permissions matrix
│       └── audit.ts                       # Append-only AuditLogs writer
├── components/
│   ├── providers/                         # StorefrontProvider (theme, auth, cart, wishlist) + Toaster
│   ├── layout/                            # Sticky Editorial Header, Instant Search Overlay, Cart Drawer, Footer
│   ├── storefront/                        # Hero, ProductCard, FilterSidebar, VariantPicker, ZoomGallery, PincodeChecker, ReviewSection, GSTInvoiceView
│   ├── checkout/                          # Multi-step Indian Address, Shipping, Coupon, GST Breakdown, Payment Modal
│   └── dashboard/                         # RBAC Sidebar, KPI Cards, Recharts Charts, Data Tables, Modals, CSV Import/Export
└── app/
    ├── sitemap.ts
    ├── robots.ts
    ├── api/                               # All storefront, checkout, webhook, account & admin REST routes
    └── (frontend)/
        ├── layout.tsx                     # Cookie-free editorial layout + Google Fonts + StorefrontProvider
        ├── styles.css                     # Tailwind v4 + Editorial Minimal Luxury light/dark tokens
        ├── page.tsx                       # Home
        ├── products/page.tsx              # PLP
        ├── products/[slug]/page.tsx       # PDP + JSON-LD
        ├── categories/[slug]/page.tsx     # Category PLP
        ├── collections/[slug]/page.tsx    # Collection Editorial PLP
        ├── cart/page.tsx                  # Cart
        ├── checkout/page.tsx              # Checkout
        ├── order-confirmation/[orderNumber]/page.tsx
        ├── orders/track/page.tsx          # Public order tracker
        ├── login/page.tsx, register/page.tsx, forgot-password/page.tsx
        ├── account/...                    # Profile, Addresses, Orders, Order Detail/Invoice, Wishlist
        ├── dashboard/...                  # Operations Dashboard (Analytics, Products, Orders, Inventory, Discounts, Customers, Reviews, Content, Settings, Audit Logs)
        └── about/page.tsx, contact/page.tsx, faq/page.tsx, policies/[slug]/page.tsx
tests/
└── commerce/                              # Vitest tests: GST, COD, coupons, inventory reservations, idempotency, RBAC
.env.example                               # Optional third-party gateway/email env var template
README.md                                  # Setup, API docs, demo accounts, Stripe/Razorpay & deployment checklist
```

---

## 8. Seed Data & Visual Assets Plan

All durable starter data and media are seeded through the Payload CLI (`pnpm exec payload createDocuments --input @...` after running `figma make verify-bootstrap` and inspecting schemas with `getCollectionSchema`):
- **Studio Photography (`generate_image` -> Payload `Media`)**: Custom editorial hero banner, promo spotlight banner, 5 category images, and studio-lit product imagery across all 5 categories — zero external broken URLs or hardcoded image arrays.
- **Catalog**: 5 Categories (*Audio & Acoustics*, *Wearables & Health*, *Desk & Workspace*, *Power & Charging*, *Everyday Carry*), 4 Brands (*NexaLab*, *Aether Audio*, *Kanso Desk*, *Veloce Power*), 4 Collections, **20 realistic tech/lifestyle products** with Indian HSN codes & GST rates, and **40+ variants** (multiple finishes/capacities, including intentional low-stock and out-of-stock SKUs to showcase inventory alerts and stock guards).
- **Demo Accounts (Payload `Users`)**: Super Admin (`admin@nexastore.in`), Inventory Manager (`inventory@nexastore.in`), Support Agent (`support@nexastore.in`), and Customer (`aarav.sharma@example.in` with saved Bengaluru, Karnataka & Mumbai, Maharashtra addresses for testing both CGST+SGST and IGST).
- **Coupons, Reviews & Historical Orders**: 3 active coupons (`NEXA10`, `WELCOME500`, `AUDIO15`), 14 reviews (12 approved verified-purchase + 2 pending moderation), 6 historical orders across statuses and payment methods (UPI, Card, COD), 4 CMS policy pages + About page, and populated `StoreSettings` + `HomeContent`.

---

## 9. Implementation Order & Verification Strategy

1. **Install packages & foundation**: Install `zod`, `react-hook-form`, `@hookform/resolvers`, `lucide-react`, `recharts`, `sonner`, `vitest`. Configure editorial typography (`Instrument Serif`, `Plus Jakarta Sans`, `JetBrains Mono`) and light/dark tokens in `styles.css` + `layout.tsx`.
2. **Payload Schema, Access & Revalidation Hooks**: Create all 18 collections, 2 globals, `src/access/roles.ts`, `src/hooks/revalidate.ts`, `src/hooks/sync-product-metrics.ts`, update `Media.ts` cache headers, and register everything in `src/payload.config.ts`. Verify bootstrap via `figma make verify-bootstrap`.
3. **Generate Imagery & Seed Real Payload Data**: Generate editorial/product photography via `generate_image`, upload to `Media` and seed all collections/globals via the Payload CLI (`payload-content` workflow), then independently verify counts and relationships.
4. **Server-Side Auth & Commerce Core (`src/lib/`)**: Implement `app-auth.ts`, `pricing.ts` (INR + CGST/SGST/IGST + shipping + COD + coupons), `inventory.ts` (TTL reservations + atomic movements), `orders.ts` (idempotency + NX numbering), `payments.ts` (Demo + Razorpay/Stripe adapters), `search.ts`, `rate-limit.ts`, `rbac.ts`, `audit.ts`, `cache.ts`, and `src/proxy.ts`.
5. **REST API Routes (`src/app/api/**`)**: Implement all auth, catalog/search, cart, checkout, payment/webhook, order-tracking, account, review, wishlist, and RBAC admin endpoints with Zod validation and standard JSON envelopes.
6. **Customer Storefront UI (`src/app/(frontend)/`)**: Build the Editorial Minimal Luxury shell (`StorefrontProvider`, sticky header with instant typo-tolerant search overlay & slide-over cart drawer, footer), Home, PLP with live multi-facet filters, PDP with zoom gallery / variant selector / pincode ETA & COD checker / verified reviews / JSON-LD, Cart, Guest & Logged-in Checkout with GST breakdown & Interactive Payment Modal, Order Confirmation + Printable GST Tax Invoice, Order Tracker, Account Portal, Auth pages, Content/Policy pages, Sitemap & Robots.
7. **Role-Based Operations Dashboard (`/dashboard/**`)**: Build KPI & Recharts analytics overview, Product & Variant manager with CSV import/export, Order fulfillment/tracking/refund manager, Inventory adjustment & movement ledger, Discount/Coupon manager, Customer management, Review moderation, Storefront Content & Store Settings editors, and Audit Log viewer.
8. **Tests, Docs & Production Delivery Verification**:
   - Write & run Vitest suite (`tests/commerce/*.test.ts`) covering GST, COD, coupons, stock reservations, idempotent orders, and RBAC.
   - Add `.env.example` and comprehensive `README.md` (API docs, demo accounts, Stripe/Razorpay setup, deployment checklist).
   - Run `pnpm exec tsc --noEmit`, scan for raw `<img>` / non-computed inline `style={{}}` / Server Component event handlers.
   - Run `figma make verify-deploy`, inspect the production route table to confirm all public catalog/editorial routes compile as static/ISR (not `ƒ (Dynamic)`), visit key routes to verify nonzero image dimensions, and prove a unique published Payload edit appears in a fresh production request.
