import Link from 'next/link'
import { ShieldCheck, Receipt, Truck } from 'lucide-react'
import type { SerializedCategory, SerializedStoreSettings } from '@/lib/commerce/cache'
import { formatINR } from '@/lib/commerce/pricing'

export function SiteFooter({
  settings,
  categories,
}: {
  settings: SerializedStoreSettings
  categories: SerializedCategory[]
}) {
  return (
    <footer className="no-print border-t border-hairline bg-stone-soft/60">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-6 border-b border-hairline pb-10 sm:grid-cols-3 sm:gap-8 sm:pb-12">
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-5 w-5 shrink-0 text-bronze" />
            <div>
              <p className="text-sm font-medium text-ink">Insured Pan-India Dispatch</p>
              <p className="mt-1 text-xs text-muted">
                Same-day dispatch from {settings.warehouseCity} via Delhivery Air & BlueDart.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Receipt className="mt-0.5 h-5 w-5 shrink-0 text-bronze" />
            <div>
              <p className="text-sm font-medium text-ink">GST Tax Invoices & B2B Input Credit</p>
              <p className="mt-1 text-xs text-muted">
                Automated CGST/SGST & IGST breakdowns with HSN codes. GSTIN: {settings.storeGstin}.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-bronze" />
            <div>
              <p className="text-sm font-medium text-ink">14-Day Doorstep Returns</p>
              <p className="mt-1 text-xs text-muted">
                {settings.codEnabled
                  ? `Tokenized UPI, Card & Netbanking payments plus verified COD up to ${formatINR(settings.codMaxOrder)}.`
                  : 'Tokenized UPI, Card & Netbanking payments with instant confirmation.'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Link href="/" className="font-display text-3xl text-ink">
              {settings.storeName}
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-muted">
              {settings.tagline} Fulfillment &amp; support: {settings.warehouseAddress}.
            </p>
            <div className="mt-4 space-y-1 font-mono text-[11px] text-muted">
              <p>{settings.supportEmail}</p>
              <p>{settings.supportPhone} · Mon–Sat, 10 AM–6 PM IST</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:col-span-3">
            <div>
              <h3 className="font-mono text-[11px] tracking-[0.12em] text-ink uppercase">Catalog</h3>
              <ul className="mt-4 space-y-2.5 text-xs text-muted">
                <li>
                  <Link href="/products" className="transition-colors hover:text-ink">
                    Shop All
                  </Link>
                </li>
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <Link href={`/categories/${cat.slug}`} className="transition-colors hover:text-ink">
                      {cat.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] tracking-[0.12em] text-ink uppercase">
                Customer Care
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs text-muted">
                <li>
                  <Link href="/orders/track" className="transition-colors hover:text-ink">
                    Track Order
                  </Link>
                </li>
                <li>
                  <Link href="/account" className="transition-colors hover:text-ink">
                    My Account
                  </Link>
                </li>
                <li>
                  <Link href="/faq" className="transition-colors hover:text-ink">
                    FAQs
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="transition-colors hover:text-ink">
                    About NexaStore
                  </Link>
                </li>
                <li>
                  <Link href="/contact" className="transition-colors hover:text-ink">
                    Customer Support
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] tracking-[0.18em] text-ink uppercase">
                Policies
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs text-muted">
                <li>
                  <Link href="/policies/shipping-policy" className="transition-colors hover:text-ink">
                    Shipping & COD Policy
                  </Link>
                </li>
                <li>
                  <Link href="/policies/return-policy" className="transition-colors hover:text-ink">
                    Returns & Warranty
                  </Link>
                </li>
                <li>
                  <Link href="/policies/privacy-policy" className="transition-colors hover:text-ink">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/policies/terms-of-service" className="transition-colors hover:text-ink">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-hairline pt-6 text-[11px] text-muted sm:flex-row">
          <p className="text-center sm:text-left">
            © {new Date().getFullYear()} {settings.storeName} Retail Pvt. Ltd. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 font-mono sm:justify-end">
            <span>UPI</span>
            <span>RuPay / Visa / MC</span>
            <span>Netbanking</span>
            <span>COD</span>
            <span>GST Ready</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
