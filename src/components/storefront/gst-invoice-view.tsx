'use client'

import { Download, Printer } from 'lucide-react'
import { formatINR } from '@/lib/commerce/pricing'

export interface InvoiceOrderShape {
  orderNumber: string
  invoiceNumber: string
  creditNoteNumber?: string | null
  placedAt: string
  email: string
  phone: string
  buyerGstin?: string | null
  status: string
  paymentStatus: string
  paymentMethod: string
  gstType?: string | null
  subtotal: number
  discountTotal: number
  couponCode?: string | null
  storeCreditApplied?: number
  giftCardCode?: string | null
  giftCardApplied?: number
  taxableAmount: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  taxTotal: number
  shippingTotal: number
  codFee: number
  grandTotal: number
  shippingAddress?: {
    fullName?: string
    phone?: string
    line1?: string
    line2?: string
    landmark?: string
    city?: string
    state?: string
    pincode?: string
    country?: string
  }
  billingAddress?: {
    fullName?: string
    phone?: string
    line1?: string
    line2?: string
    landmark?: string
    city?: string
    state?: string
    pincode?: string
    country?: string
  }
  items?: Array<{
    titleSnapshot: string
    variantTitleSnapshot: string
    sku: string
    hsnCode: string
    gstRate: number
    quantity: number
    unitPriceSnapshot: number
    discountAmount?: number
    cgstAmount?: number
    sgstAmount?: number
    igstAmount?: number
    taxAmount?: number
    lineTotal: number
  }>
}

export function GstInvoiceView({
  order,
  storeGstin,
  warehouseAddress,
  storeName = 'NexaStore',
}: {
  order: InvoiceOrderShape
  storeGstin: string
  warehouseAddress: string
  storeName?: string
}) {
  const isIntra = order.gstType === 'intra_state'
  const addr = order.shippingAddress
  const bill = order.billingAddress
  const hasDistinctBilling = Boolean(
    bill?.line1 &&
      (bill.line1 !== addr?.line1 || bill.pincode !== addr?.pincode || bill.fullName !== addr?.fullName),
  )
  const invoiceDownloadUrl = `/api/orders/${encodeURIComponent(order.orderNumber)}/invoice?email=${encodeURIComponent(order.email)}`
  const creditNoteDownloadUrl = order.creditNoteNumber
    ? `/api/orders/${encodeURIComponent(order.orderNumber)}/invoice?type=credit_note&email=${encodeURIComponent(order.email)}`
    : null

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-6">
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.2em] text-muted uppercase">
            Tax Invoice (Original for Recipient)
          </p>
          <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">{storeName} Retail Pvt. Ltd.</h2>
          <p className="mt-1 break-words text-xs text-muted">{warehouseAddress}</p>
          <p className="mt-1 font-mono text-xs break-all text-ink">Supplier GSTIN: {storeGstin}</p>
        </div>

        <div className="space-y-1 text-left sm:text-right">
          <p className="font-mono text-xs text-muted">
            Invoice No: <strong className="text-ink">{order.invoiceNumber}</strong>
          </p>
          <p className="font-mono text-xs text-muted">
            Order No: <strong className="text-ink">{order.orderNumber}</strong>
          </p>
          <p className="font-mono text-xs text-muted">
            Date:{' '}
            <strong className="text-ink">
              {new Date(order.placedAt).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </strong>
          </p>
          <div className="no-print mt-3 flex flex-wrap justify-start gap-2 sm:justify-end">
            <a
              href={invoiceDownloadUrl}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-canvas transition hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              Download GST PDF
            </a>
            {creditNoteDownloadUrl && (
              <a
                href={creditNoteDownloadUrl}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-4 py-1.5 text-xs font-medium text-ink transition hover:border-ink"
              >
                <Download className="h-3.5 w-3.5" />
                Credit Note PDF ({order.creditNoteNumber})
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-4 py-1.5 text-xs font-medium text-ink transition hover:border-ink"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 border-b border-hairline pb-6 text-xs sm:grid-cols-2">
        <div>
          <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
            Billed & Shipped To
          </p>
          <p className="mt-1.5 font-semibold text-ink">{addr?.fullName}</p>
          <p className="text-muted">
            {addr?.line1}
            {addr?.line2 ? `, ${addr.line2}` : ''}
          </p>
          {addr?.landmark && <p className="text-muted">Landmark: {addr.landmark}</p>}
          <p className="text-muted">
            {addr?.city}, {addr?.state} — {addr?.pincode}
          </p>
          <p className="mt-1 font-mono text-muted">
            {order.email} · {order.phone}
          </p>
          {order.buyerGstin && (
            <p className="mt-1 font-mono font-medium text-ink">Buyer GSTIN: {order.buyerGstin}</p>
          )}
          {hasDistinctBilling && bill && (
            <div className="mt-3 border-t border-hairline pt-2.5">
              <p className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase">
                Billing Entity
              </p>
              <p className="mt-1 font-medium text-ink">{bill.fullName}</p>
              <p className="text-muted">
                {bill.line1}
                {bill.line2 ? `, ${bill.line2}` : ''} · {bill.city}, {bill.state} — {bill.pincode}
              </p>
            </div>
          )}
        </div>
        <div className="sm:text-right">
          <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
            Tax & Payment Details
          </p>
          <p className="mt-1.5 text-ink">
            Place of Supply: <strong>{addr?.state || 'Karnataka'}</strong>
          </p>
          <p className="text-muted">
            Tax Regime: {isIntra ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
          </p>
          <p className="mt-1 text-muted uppercase">
            Payment: {order.paymentMethod} ({order.paymentStatus.replace(/_/g, ' ')})
          </p>
        </div>
      </div>

      <div className="mt-6 space-y-3 sm:hidden print:hidden">
        {(order.items ?? []).map((item, i) => (
          <div key={`${item.sku}-m-${i}`} className="rounded-xl border border-hairline bg-canvas p-3.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-ink">{item.titleSnapshot}</p>
                <p className="mt-0.5 font-mono text-[11px] text-muted">
                  {item.variantTitleSnapshot} · {item.sku}
                </p>
              </div>
              <span className="shrink-0 font-mono font-semibold text-ink">
                {formatINR(item.lineTotal, true)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-hairline pt-2 font-mono text-[11px] text-muted">
              <span>HSN {item.hsnCode}</span>
              <span>Qty {item.quantity}</span>
              <span>GST {item.gstRate}%</span>
              {isIntra ? (
                <span>
                  CGST {formatINR(item.cgstAmount ?? 0, true)} · SGST {formatINR(item.sgstAmount ?? 0, true)}
                </span>
              ) : (
                <span>IGST {formatINR(item.igstAmount ?? 0, true)}</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 hidden overflow-x-auto sm:block print:block">
        <table className="w-full min-w-[600px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-hairline font-mono text-[10px] tracking-wider text-muted uppercase">
              <th className="py-2.5 pr-3">Description & SKU</th>
              <th className="py-2.5 px-2">HSN</th>
              <th className="py-2.5 px-2 text-right">Qty</th>
              <th className="py-2.5 px-2 text-right">GST %</th>
              {isIntra ? (
                <>
                  <th className="py-2.5 px-2 text-right">CGST</th>
                  <th className="py-2.5 px-2 text-right">SGST</th>
                </>
              ) : (
                <th className="py-2.5 px-2 text-right">IGST</th>
              )}
              <th className="py-2.5 pl-2 text-right">Total (INR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {(order.items ?? []).map((item, i) => (
              <tr key={`${item.sku}-${i}`}>
                <td className="py-3 pr-3">
                  <p className="font-medium text-ink">{item.titleSnapshot}</p>
                  <p className="font-mono text-[11px] text-muted">
                    {item.variantTitleSnapshot} · {item.sku}
                  </p>
                </td>
                <td className="py-3 px-2 font-mono text-muted">{item.hsnCode}</td>
                <td className="py-3 px-2 text-right font-mono text-ink">{item.quantity}</td>
                <td className="py-3 px-2 text-right font-mono text-muted">{item.gstRate}%</td>
                {isIntra ? (
                  <>
                    <td className="py-3 px-2 text-right font-mono text-muted">
                      {formatINR(item.cgstAmount ?? 0, true)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-muted">
                      {formatINR(item.sgstAmount ?? 0, true)}
                    </td>
                  </>
                ) : (
                  <td className="py-3 px-2 text-right font-mono text-muted">
                    {formatINR(item.igstAmount ?? 0, true)}
                  </td>
                )}
                <td className="py-3 pl-2 text-right font-mono font-medium text-ink">
                  {formatINR(item.lineTotal, true)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex justify-end border-t border-hairline pt-6">
        <div className="w-full max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-muted">
            <span>Taxable Value</span>
            <span className="font-mono text-ink">{formatINR(order.taxableAmount, true)}</span>
          </div>
          {isIntra ? (
            <>
              <div className="flex justify-between text-muted">
                <span>CGST Total</span>
                <span className="font-mono text-ink">{formatINR(order.cgstTotal, true)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>SGST Total</span>
                <span className="font-mono text-ink">{formatINR(order.sgstTotal, true)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between text-muted">
              <span>IGST Total</span>
              <span className="font-mono text-ink">{formatINR(order.igstTotal, true)}</span>
            </div>
          )}
          {order.discountTotal > 0 && (
            <div className="flex justify-between text-sage">
              <span>Discount {order.couponCode ? `(${order.couponCode})` : ''}</span>
              <span className="font-mono">-{formatINR(order.discountTotal, true)}</span>
            </div>
          )}
          <div className="flex justify-between text-muted">
            <span>Shipping</span>
            <span className="font-mono text-ink">
              {order.shippingTotal === 0 ? 'FREE' : formatINR(order.shippingTotal, true)}
            </span>
          </div>
          {order.codFee > 0 && (
            <div className="flex justify-between text-muted">
              <span>COD Handling Fee</span>
              <span className="font-mono text-ink">{formatINR(order.codFee, true)}</span>
            </div>
          )}
          {(order.storeCreditApplied ?? 0) > 0 && (
            <div className="flex justify-between text-sage">
              <span>Store Credit Applied</span>
              <span className="font-mono">-{formatINR(order.storeCreditApplied ?? 0, true)}</span>
            </div>
          )}
          {(order.giftCardApplied ?? 0) > 0 && (
            <div className="flex justify-between text-sage">
              <span>Gift Card {order.giftCardCode ? `(${order.giftCardCode})` : ''}</span>
              <span className="font-mono">-{formatINR(order.giftCardApplied ?? 0, true)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-hairline pt-2.5 text-sm font-semibold text-ink">
            <span>Grand Total (INR)</span>
            <span className="font-mono">{formatINR(order.grandTotal, true)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
