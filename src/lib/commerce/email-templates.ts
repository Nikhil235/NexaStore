import { formatINR } from './pricing'

export interface EmailStoreContext {
  storeName: string
  tagline?: string
  supportEmail: string
  supportPhone?: string
  warehouseCity?: string
  warehouseAddress?: string
  storeGstin?: string
  siteUrl?: string
}

export interface EmailOrderItemSnapshot {
  titleSnapshot: string
  variantTitleSnapshot?: string
  sku?: string
  hsnCode?: string
  gstRate?: number
  quantity: number
  unitPriceSnapshot?: number
  lineTotal: number
}

export interface EmailAddressSnapshot {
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

export interface EmailShipmentSnapshot {
  carrier?: string
  trackingNumber?: string
  trackingUrl?: string
  estimatedDelivery?: string
  shippedAt?: string
  deliveredAt?: string
}

export interface EmailReturnSnapshot {
  status?: 'none' | 'requested' | 'approved' | 'rejected' | 'completed' | string
  reason?: string
  requestedAt?: string
  resolutionNote?: string
}

export interface EmailOrderSnapshot {
  orderNumber: string
  invoiceNumber?: string
  email: string
  paymentMethod?: string
  paymentStatus?: string
  status?: string
  subtotal: number
  discountTotal?: number
  couponCode?: string
  gstType?: 'intra_state' | 'inter_state' | string
  taxableAmount?: number
  cgstTotal?: number
  sgstTotal?: number
  igstTotal?: number
  taxTotal?: number
  shippingTotal?: number
  codFee?: number
  grandTotal: number
  shippingAddress?: EmailAddressSnapshot
  items?: EmailOrderItemSnapshot[]
  shipment?: EmailShipmentSnapshot
  returnRequest?: EmailReturnSnapshot
}

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

const DEFAULT_STORE: EmailStoreContext = {
  storeName: 'NexaStore India',
  tagline: 'Curated Tech & Everyday Carry',
  supportEmail: 'concierge@nexastore.in',
  supportPhone: '+91 80 4123 9800',
  warehouseCity: 'Bengaluru',
  storeGstin: '29AABCN4821M1Z5',
}

export function escapeHtml(value: unknown): string {
  const str = String(value ?? '')
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function sanitizeTrackingUrl(url?: string | null): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

function normalizeStore(store?: Partial<EmailStoreContext>): EmailStoreContext {
  const cleanSiteUrl = sanitizeTrackingUrl(store?.siteUrl)
  return {
    storeName: store?.storeName?.trim() || DEFAULT_STORE.storeName,
    tagline: store?.tagline?.trim() || DEFAULT_STORE.tagline,
    supportEmail: store?.supportEmail?.trim() || DEFAULT_STORE.supportEmail,
    supportPhone: store?.supportPhone?.trim() || DEFAULT_STORE.supportPhone,
    warehouseCity: store?.warehouseCity?.trim() || DEFAULT_STORE.warehouseCity,
    warehouseAddress: store?.warehouseAddress?.trim(),
    storeGstin: store?.storeGstin?.trim() || DEFAULT_STORE.storeGstin,
    siteUrl: cleanSiteUrl ? cleanSiteUrl.replace(/\/$/, '') : undefined,
  }
}

function orderDetailUrl(store: EmailStoreContext, orderNumber: string): string | null {
  if (!store.siteUrl) return null
  return `${store.siteUrl}/orders/${encodeURIComponent(orderNumber)}`
}

function orderInvoicePdfUrl(store: EmailStoreContext, orderNumber: string, email: string): string | null {
  if (!store.siteUrl) return null
  return `${store.siteUrl}/api/orders/${encodeURIComponent(orderNumber)}/invoice?email=${encodeURIComponent(email)}`
}

function formatPaymentMethodLabel(method?: string): string {
  switch (method) {
    case 'upi':
      return 'UPI'
    case 'card':
      return 'Credit / Debit Card'
    case 'netbanking':
      return 'Netbanking'
    case 'cod':
      return 'Cash on Delivery (COD)'
    default:
      return method ? method.toUpperCase() : 'Online Payment'
  }
}

function renderBadge(label: string, tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral'): string {
  const palette: Record<typeof tone, { bg: string; fg: string; border: string }> = {
    success: { bg: '#ecfdf5', fg: '#065f46', border: '#a7f3d0' },
    info: { bg: '#eff6ff', fg: '#1e40af', border: '#bfdbfe' },
    warning: { bg: '#fffbeb', fg: '#92400e', border: '#fde68a' },
    danger: { bg: '#fef2f2', fg: '#991b1b', border: '#fecaca' },
    neutral: { bg: '#f1f5f9', fg: '#334155', border: '#cbd5e1' },
  }
  const c = palette[tone]
  return `<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;background:${c.bg};color:${c.fg};border:1px solid ${c.border};">${escapeHtml(label)}</span>`
}

function renderOrderItemsAndTotalsHtml(order: EmailOrderSnapshot): string {
  const items = Array.isArray(order.items) ? order.items : []
  const itemRows = items
    .map((item) => {
      const variantLabel = item.variantTitleSnapshot
        ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${escapeHtml(item.variantTitleSnapshot)}</div>`
        : ''
      const metaParts: string[] = []
      if (item.sku) metaParts.push(`SKU: ${escapeHtml(item.sku)}`)
      if (item.hsnCode) metaParts.push(`HSN: ${escapeHtml(item.hsnCode)}`)
      if (typeof item.gstRate === 'number') metaParts.push(`GST ${item.gstRate}%`)
      const metaLine =
        metaParts.length > 0
          ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${metaParts.join(' &middot; ')}</div>`
          : ''

      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top;">
            <div style="font-size:14px;font-weight:600;color:#0f172a;">${escapeHtml(item.titleSnapshot)}</div>
            ${variantLabel}
            ${metaLine}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:13px;color:#334155;vertical-align:top;">
            ${item.quantity}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:13px;font-weight:600;color:#0f172a;vertical-align:top;white-space:nowrap;">
            ${escapeHtml(formatINR(item.lineTotal, true))}
          </td>
        </tr>`
    })
    .join('')

  const itemsTable =
    items.length > 0
      ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:16px;">
        <thead>
          <tr style="background:#f8fafc;">
            <th align="left" style="padding:8px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;border-bottom:1px solid #cbd5e1;">Item</th>
            <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;border-bottom:1px solid #cbd5e1;">Qty</th>
            <th align="right" style="padding:8px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;border-bottom:1px solid #cbd5e1;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows}
        </tbody>
      </table>`
      : ''

  const discount = Number(order.discountTotal || 0)
  const shipping = Number(order.shippingTotal || 0)
  const codFee = Number(order.codFee || 0)
  const taxTotal = Number(order.taxTotal || 0)
  const cgst = Number(order.cgstTotal || 0)
  const sgst = Number(order.sgstTotal || 0)
  const igst = Number(order.igstTotal || 0)
  const isIntraState = order.gstType === 'intra_state' || (cgst > 0 || sgst > 0)

  const summaryRows: string[] = [
    summaryRow('Subtotal', formatINR(order.subtotal, true)),
  ]
  if (discount > 0) {
    const label = order.couponCode ? `Discount (${escapeHtml(order.couponCode)})` : 'Discount'
    summaryRows.push(summaryRow(label, `-${formatINR(discount, true)}`, '#065f46'))
  }
  if (isIntraState && (cgst > 0 || sgst > 0)) {
    summaryRows.push(summaryRow('CGST (Included)', formatINR(cgst, true)))
    summaryRows.push(summaryRow('SGST (Included)', formatINR(sgst, true)))
  } else if (igst > 0) {
    summaryRows.push(summaryRow('IGST (Included)', formatINR(igst, true)))
  } else if (taxTotal > 0) {
    summaryRows.push(summaryRow('GST (Included)', formatINR(taxTotal, true)))
  }
  summaryRows.push(
    summaryRow('Shipping', shipping > 0 ? formatINR(shipping, true) : 'FREE'),
  )
  if (codFee > 0) {
    summaryRows.push(summaryRow('COD Handling Fee', formatINR(codFee, true)))
  }

  return `
    ${itemsTable}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:12px;">
      <tbody>
        ${summaryRows.join('')}
        <tr>
          <td style="padding:10px 8px 4px;border-top:2px solid #0f172a;font-size:15px;font-weight:700;color:#0f172a;">Grand Total</td>
          <td style="padding:10px 8px 4px;border-top:2px solid #0f172a;text-align:right;font-size:15px;font-weight:700;color:#0f172a;white-space:nowrap;">${escapeHtml(formatINR(order.grandTotal, true))}</td>
        </tr>
      </tbody>
    </table>`
}

function summaryRow(labelHtml: string, valueText: string, valueColor = '#334155'): string {
  return `
    <tr>
      <td style="padding:4px 8px;font-size:13px;color:#475569;">${labelHtml}</td>
      <td style="padding:4px 8px;text-align:right;font-size:13px;color:${valueColor};white-space:nowrap;">${escapeHtml(valueText)}</td>
    </tr>`
}

function renderShippingAddressHtml(address?: EmailAddressSnapshot): string {
  if (!address || (!address.fullName && !address.line1)) return ''
  const lines = [
    address.fullName ? `<strong>${escapeHtml(address.fullName)}</strong>` : '',
    address.line1 ? escapeHtml(address.line1) : '',
    address.line2 ? escapeHtml(address.line2) : '',
    address.landmark ? `Landmark: ${escapeHtml(address.landmark)}` : '',
    [address.city, address.state, address.pincode].filter(Boolean).map(escapeHtml).join(', '),
    address.country ? escapeHtml(address.country) : '',
    address.phone ? `Phone: ${escapeHtml(address.phone)}` : '',
  ].filter(Boolean)

  return `
    <div style="margin-top:18px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#475569;margin-bottom:6px;">Shipping Address</div>
      <div style="font-size:13px;line-height:1.5;color:#1e293b;">${lines.join('<br/>')}</div>
    </div>`
}

function renderTrackingBlockHtml(shipment?: EmailShipmentSnapshot): string {
  if (!shipment) return ''
  const safeUrl = sanitizeTrackingUrl(shipment.trackingUrl)
  if (!shipment.carrier && !shipment.trackingNumber && !safeUrl && !shipment.estimatedDelivery) {
    return ''
  }

  return `
    <div style="margin-top:16px;padding:12px 14px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#1e40af;margin-bottom:6px;">Shipment Tracking</div>
      ${shipment.carrier ? `<div style="font-size:13px;color:#1e293b;"><strong>Courier:</strong> ${escapeHtml(shipment.carrier)}</div>` : ''}
      ${shipment.trackingNumber ? `<div style="font-size:13px;color:#1e293b;"><strong>Tracking ID:</strong> <code style="background:#ffffff;padding:1px 5px;border-radius:4px;border:1px solid #cbd5e1;">${escapeHtml(shipment.trackingNumber)}</code></div>` : ''}
      ${shipment.estimatedDelivery ? `<div style="font-size:13px;color:#1e293b;"><strong>Estimated Delivery:</strong> ${escapeHtml(shipment.estimatedDelivery)}</div>` : ''}
      ${safeUrl ? `<div style="margin-top:10px;"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:8px 14px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">Track Shipment</a></div>` : ''}
    </div>`
}

function renderOrderMetaHtml(order: EmailOrderSnapshot): string {
  const parts: string[] = [
    `<span><strong>Order:</strong> ${escapeHtml(order.orderNumber)}</span>`,
  ]
  if (order.invoiceNumber) {
    parts.push(`<span><strong>Invoice:</strong> ${escapeHtml(order.invoiceNumber)}</span>`)
  }
  if (order.paymentMethod) {
    parts.push(`<span><strong>Payment:</strong> ${escapeHtml(formatPaymentMethodLabel(order.paymentMethod))}</span>`)
  }
  return `<div style="margin-top:10px;font-size:13px;color:#475569;line-height:1.6;">${parts.join(' &nbsp;&middot;&nbsp; ')}</div>`
}

function renderActionButtonHtml(label: string, href: string | null): string {
  const safe = sanitizeTrackingUrl(href)
  if (!safe) return ''
  return `
    <div style="margin-top:20px;">
      <a href="${escapeHtml(safe)}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">${escapeHtml(label)}</a>
    </div>`
}

function wrapEmailLayout(params: {
  preheader: string
  badgeHtml: string
  heading: string
  introHtml: string
  bodyHtml: string
  store: EmailStoreContext
}): string {
  const { store } = params
  const supportParts = [
    `<a href="mailto:${escapeHtml(store.supportEmail)}" style="color:#0f172a;text-decoration:underline;">${escapeHtml(store.supportEmail)}</a>`,
    store.supportPhone ? escapeHtml(store.supportPhone) : '',
  ]
    .filter(Boolean)
    .join(' &middot; ')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#0f172a;padding:20px 24px;color:#ffffff;">
              <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">${escapeHtml(store.storeName)}</div>
              ${store.tagline ? `<div style="font-size:12px;color:#cbd5e1;margin-top:2px;">${escapeHtml(store.tagline)}</div>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <div style="margin-bottom:10px;">${params.badgeHtml}</div>
              <h1 style="margin:0 0 10px;font-size:21px;line-height:1.3;color:#0f172a;">${escapeHtml(params.heading)}</h1>
              <div style="font-size:14px;line-height:1.6;color:#334155;">${params.introHtml}</div>
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 24px;font-size:12px;line-height:1.5;color:#475569;">
              <div><strong>Need help?</strong> Contact ${supportParts}</div>
              ${store.storeGstin || store.warehouseCity ? `<div style="margin-top:4px;color:#64748b;">${[store.warehouseCity ? `Dispatch Hub: ${escapeHtml(store.warehouseCity)}` : '', store.storeGstin ? `GSTIN: ${escapeHtml(store.storeGstin)}` : ''].filter(Boolean).join(' &middot; ')}</div>` : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function renderOrderTextBlock(order: EmailOrderSnapshot, store: EmailStoreContext): string {
  const lines: string[] = [
    `Order Number: ${order.orderNumber}`,
    order.invoiceNumber ? `Invoice Number: ${order.invoiceNumber}` : '',
    order.paymentMethod ? `Payment Method: ${formatPaymentMethodLabel(order.paymentMethod)}` : '',
    '',
  ].filter((l) => l !== '')

  if (order.items && order.items.length > 0) {
    lines.push('Items:')
    for (const item of order.items) {
      const variant = item.variantTitleSnapshot ? ` (${item.variantTitleSnapshot})` : ''
      const taxMeta = [
        item.sku ? `SKU ${item.sku}` : '',
        item.hsnCode ? `HSN ${item.hsnCode}` : '',
        typeof item.gstRate === 'number' ? `GST ${item.gstRate}%` : '',
      ]
        .filter(Boolean)
        .join(', ')
      lines.push(
        `- ${item.titleSnapshot}${variant} x${item.quantity} = ${formatINR(item.lineTotal, true)}${taxMeta ? ` [${taxMeta}]` : ''}`,
      )
    }
    lines.push('')
  }

  lines.push(`Subtotal: ${formatINR(order.subtotal, true)}`)
  if ((order.discountTotal || 0) > 0) {
    lines.push(
      `Discount${order.couponCode ? ` (${order.couponCode})` : ''}: -${formatINR(order.discountTotal || 0, true)}`,
    )
  }
  const cgst = Number(order.cgstTotal || 0)
  const sgst = Number(order.sgstTotal || 0)
  const igst = Number(order.igstTotal || 0)
  const taxTotal = Number(order.taxTotal || 0)
  if (order.gstType === 'intra_state' && (cgst > 0 || sgst > 0)) {
    lines.push(`CGST (Included): ${formatINR(cgst, true)}`)
    lines.push(`SGST (Included): ${formatINR(sgst, true)}`)
  } else if (igst > 0) {
    lines.push(`IGST (Included): ${formatINR(igst, true)}`)
  } else if (taxTotal > 0) {
    lines.push(`GST (Included): ${formatINR(taxTotal, true)}`)
  }
  lines.push(
    `Shipping: ${(order.shippingTotal || 0) > 0 ? formatINR(order.shippingTotal || 0, true) : 'FREE'}`,
  )
  if ((order.codFee || 0) > 0) {
    lines.push(`COD Handling Fee: ${formatINR(order.codFee || 0, true)}`)
  }
  lines.push(`Grand Total: ${formatINR(order.grandTotal, true)}`)

  if (order.shippingAddress?.line1) {
    const a = order.shippingAddress
    lines.push(
      '',
      'Shipping Address:',
      [a.fullName, a.line1, a.line2, a.landmark ? `Landmark: ${a.landmark}` : '', [a.city, a.state, a.pincode].filter(Boolean).join(', '), a.country, a.phone ? `Phone: ${a.phone}` : '']
        .filter(Boolean)
        .join('\n'),
    )
  }

  if (order.shipment) {
    const safeUrl = sanitizeTrackingUrl(order.shipment.trackingUrl)
    if (order.shipment.carrier || order.shipment.trackingNumber || safeUrl) {
      lines.push('', 'Tracking:')
      if (order.shipment.carrier) lines.push(`Courier: ${order.shipment.carrier}`)
      if (order.shipment.trackingNumber) lines.push(`Tracking ID: ${order.shipment.trackingNumber}`)
      if (order.shipment.estimatedDelivery) lines.push(`Estimated Delivery: ${order.shipment.estimatedDelivery}`)
      if (safeUrl) lines.push(`Track Link: ${safeUrl}`)
    }
  }

  const orderUrl = orderDetailUrl(store, order.orderNumber)
  if (orderUrl) {
    lines.push('', `View Order: ${orderUrl}`)
  }

  lines.push(
    '',
    `Support: ${store.supportEmail}${store.supportPhone ? ` | ${store.supportPhone}` : ''}`,
    store.storeGstin ? `${store.storeName} | GSTIN: ${store.storeGstin}` : store.storeName,
  )

  return lines.join('\n')
}

export function renderOrderConfirmationEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
  options?: { isCod?: boolean },
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const isCod = Boolean(options?.isCod || order.paymentMethod === 'cod')
  const subject = isCod
    ? `COD Order Confirmed — ${order.orderNumber} | ${store.storeName}`
    : `Order Confirmed — ${order.orderNumber} | ${store.storeName}`
  const heading = isCod ? 'Cash on Delivery Order Confirmed' : 'Thank You — Your Order is Confirmed'
  const intro = isCod
    ? `Your Cash on Delivery order <strong>${escapeHtml(order.orderNumber)}</strong> for <strong>${escapeHtml(formatINR(order.grandTotal, true))}</strong> is confirmed and being prepared${store.warehouseCity ? ` at our ${escapeHtml(store.warehouseCity)} studio` : ''}. Keep exact cash or UPI ready at delivery.`
    : `We have received your payment for order <strong>${escapeHtml(order.orderNumber)}</strong> (${escapeHtml(formatINR(order.grandTotal, true))}). Our team is preparing your items for dispatch.`

  const pdfUrl = orderInvoicePdfUrl(store, order.orderNumber, order.email)
  const bodyHtml = [
    renderOrderMetaHtml(order),
    renderOrderItemsAndTotalsHtml(order),
    renderShippingAddressHtml(order.shippingAddress),
    renderActionButtonHtml('View Order & GST Invoice', orderDetailUrl(store, order.orderNumber)),
    pdfUrl ? renderActionButtonHtml('Download GST Tax Invoice (PDF)', pdfUrl) : '',
  ].join('')

  return {
    subject,
    html: wrapEmailLayout({
      preheader: `Order ${order.orderNumber} (${formatINR(order.grandTotal, true)}) confirmed.`,
      badgeHtml: renderBadge(isCod ? 'COD Confirmed' : 'Payment Verified', 'success'),
      heading,
      introHtml: intro,
      bodyHtml,
      store,
    }),
    text: `${heading}\n\n${isCod ? 'Your Cash on Delivery order is confirmed.' : 'Your payment has been verified and your order is confirmed.'}\n\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderPaymentFailedEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
  options?: { reason?: string },
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const reasonText = options?.reason?.trim()
    ? options.reason.trim()
    : 'Your payment could not be completed by the bank or payment gateway.'
  const retryUrl = store.siteUrl
    ? `${store.siteUrl}/checkout?retryOrder=${encodeURIComponent(order.orderNumber)}`
    : orderDetailUrl(store, order.orderNumber)

  const bodyHtml = [
    renderOrderMetaHtml(order),
    `<div style="margin-top:14px;padding:12px 14px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;font-size:13px;color:#991b1b;"><strong>Payment Notice:</strong> ${escapeHtml(reasonText)} No items were charged by ${escapeHtml(store.storeName)}. Your cart items remain safe if you want to retry.</div>`,
    renderOrderItemsAndTotalsHtml(order),
    renderActionButtonHtml('Retry Payment', retryUrl),
  ].join('')

  return {
    subject: `Action Needed: Payment Unsuccessful — ${order.orderNumber} | ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Payment did not complete for order ${order.orderNumber}.`,
      badgeHtml: renderBadge('Payment Failed', 'danger'),
      heading: 'Your Payment Could Not Be Completed',
      introHtml: `We could not process payment for order <strong>${escapeHtml(order.orderNumber)}</strong>. You can retry with UPI, card, netbanking, or Cash on Delivery.`,
      bodyHtml,
      store,
    }),
    text: `Your Payment Could Not Be Completed\n\nOrder ${order.orderNumber} could not be paid.\nReason: ${reasonText}\n${retryUrl ? `Retry Payment: ${retryUrl}\n` : ''}\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderPasswordResetEmail(params: {
  resetUrl: string
  expiresInMinutes?: number
  store?: Partial<EmailStoreContext>
}): RenderedEmail {
  const store = normalizeStore(params.store)
  const expiresInMinutes = params.expiresInMinutes ?? 60
  const safeResetUrl = sanitizeTrackingUrl(params.resetUrl) || params.resetUrl

  const bodyHtml = `
    <div style="margin-top:18px;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#334155;">
      <div>This password reset link is <strong>single-use</strong> and expires in <strong>${expiresInMinutes} minutes</strong>.</div>
      <div style="margin-top:14px;">
        <a href="${escapeHtml(safeResetUrl)}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Reset Password</a>
      </div>
      <div style="margin-top:14px;font-size:12px;color:#64748b;word-break:break-all;">
        If the button above does not work, copy and paste this URL into your browser:<br/>
        <span style="color:#0f172a;">${escapeHtml(safeResetUrl)}</span>
      </div>
    </div>
    <p style="margin:16px 0 0;font-size:13px;color:#475569;">If you did not request a password reset, you can safely ignore this email—your account password remains unchanged.</p>`

  return {
    subject: `Reset your ${store.storeName} password`,
    html: wrapEmailLayout({
      preheader: `Use this single-use link (valid for ${expiresInMinutes} minutes) to reset your password.`,
      badgeHtml: renderBadge('Security Notice', 'info'),
      heading: 'Reset Your Password',
      introHtml: `We received a request to reset the password for your <strong>${escapeHtml(store.storeName)}</strong> account.`,
      bodyHtml,
      store,
    }),
    text: `Reset Your Password\n\nWe received a request to reset your ${store.storeName} account password.\nThis link is single-use and expires in ${expiresInMinutes} minutes:\n${safeResetUrl}\n\nIf you did not request this, ignore this email and your password will remain unchanged.\n\nSupport: ${store.supportEmail}${store.supportPhone ? ` | ${store.supportPhone}` : ''}`,
  }
}

export function renderEmailVerificationEmail(params: {
  verifyUrl: string
  expiresInHours?: number
  store?: Partial<EmailStoreContext>
}): RenderedEmail {
  const store = normalizeStore(params.store)
  const expiresInHours = params.expiresInHours ?? 24
  const safeVerifyUrl = sanitizeTrackingUrl(params.verifyUrl) || params.verifyUrl

  const bodyHtml = `
    <div style="margin-top:18px;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#334155;">
      <div>Confirm this email address to mark your account verified. This link remains valid for <strong>${expiresInHours} hours</strong>.</div>
      <div style="margin-top:14px;">
        <a href="${escapeHtml(safeVerifyUrl)}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Verify Email Address</a>
      </div>
      <div style="margin-top:14px;font-size:12px;color:#64748b;word-break:break-all;">
        If the button above does not work, copy and paste this URL into your browser:<br/>
        <span style="color:#0f172a;">${escapeHtml(safeVerifyUrl)}</span>
      </div>
    </div>
    <p style="margin:16px 0 0;font-size:13px;color:#475569;">If you did not create an account on ${escapeHtml(store.storeName)}, you can safely ignore this message.</p>`

  return {
    subject: `Verify your email for ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Confirm your email address for ${store.storeName} (valid for ${expiresInHours} hours).`,
      badgeHtml: renderBadge('Email Verification', 'info'),
      heading: 'Confirm Your Email Address',
      introHtml: `Welcome to <strong>${escapeHtml(store.storeName)}</strong>. Please verify your email address to secure your customer account and order updates.`,
      bodyHtml,
      store,
    }),
    text: `Confirm Your Email Address\n\nWelcome to ${store.storeName}. Verify your email within ${expiresInHours} hours using this link:\n${safeVerifyUrl}\n\nIf you did not create an account, ignore this email.\n\nSupport: ${store.supportEmail}${store.supportPhone ? ` | ${store.supportPhone}` : ''}`,
  }
}

export function renderShipmentDispatchedEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const trackingHtml = renderTrackingBlockHtml(order.shipment)
  const bodyHtml = [
    renderOrderMetaHtml(order),
    trackingHtml,
    renderOrderItemsAndTotalsHtml(order),
    renderShippingAddressHtml(order.shippingAddress),
    renderActionButtonHtml('Track & View Order', orderDetailUrl(store, order.orderNumber)),
  ].join('')

  return {
    subject: `Order Dispatched — ${order.orderNumber} | ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Your order ${order.orderNumber} has shipped${order.shipment?.carrier ? ` via ${order.shipment.carrier}` : ''}.`,
      badgeHtml: renderBadge('Shipped', 'info'),
      heading: 'Your Order is On the Way',
      introHtml: `Great news! Order <strong>${escapeHtml(order.orderNumber)}</strong> has been dispatched${store.warehouseCity ? ` from our ${escapeHtml(store.warehouseCity)} hub` : ''}.`,
      bodyHtml,
      store,
    }),
    text: `Your Order is On the Way\n\nOrder ${order.orderNumber} has been dispatched.\n\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderOrderDeliveredEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const bodyHtml = [
    renderOrderMetaHtml(order),
    renderTrackingBlockHtml(order.shipment),
    renderOrderItemsAndTotalsHtml(order),
    renderShippingAddressHtml(order.shippingAddress),
    renderActionButtonHtml('View Order & Download Invoice', orderDetailUrl(store, order.orderNumber)),
  ].join('')

  return {
    subject: `Delivered — ${order.orderNumber} | ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Order ${order.orderNumber} has been delivered.`,
      badgeHtml: renderBadge('Delivered', 'success'),
      heading: 'Your Order Has Been Delivered',
      introHtml: `Order <strong>${escapeHtml(order.orderNumber)}</strong> has been marked delivered. Thank you for shopping with ${escapeHtml(store.storeName)}.`,
      bodyHtml,
      store,
    }),
    text: `Your Order Has Been Delivered\n\nOrder ${order.orderNumber} has been delivered. Thank you for shopping with ${store.storeName}.\n\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderRefundProcessedEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
  options?: { refundAmount: number; isPartial?: boolean; referenceId?: string },
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const refundAmount = Number(options?.refundAmount ?? order.grandTotal)
  const isPartial = Boolean(options?.isPartial)
  const heading = isPartial ? 'Partial Refund Processed' : 'Refund Processed'

  const refundCard = `
    <div style="margin-top:14px;padding:12px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;font-size:13px;color:#065f46;">
      <div><strong>Refund Amount:</strong> ${escapeHtml(formatINR(refundAmount, true))} (${isPartial ? 'Partial Refund' : 'Full Refund'})</div>
      ${options?.referenceId ? `<div style="margin-top:4px;"><strong>Reference ID:</strong> ${escapeHtml(options.referenceId)}</div>` : ''}
      <div style="margin-top:4px;">Refunds typically settle to your original payment method within 5–7 business days depending on your bank.</div>
    </div>`

  const bodyHtml = [
    renderOrderMetaHtml(order),
    refundCard,
    renderOrderItemsAndTotalsHtml(order),
    renderShippingAddressHtml(order.shippingAddress),
    renderActionButtonHtml('View Order Details', orderDetailUrl(store, order.orderNumber)),
  ].join('')

  return {
    subject: `Refund Processed — ${order.orderNumber} | ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Refund of ${formatINR(refundAmount, true)} processed for order ${order.orderNumber}.`,
      badgeHtml: renderBadge(isPartial ? 'Partial Refund' : 'Refunded', 'success'),
      heading,
      introHtml: `A ${isPartial ? 'partial ' : ''}refund of <strong>${escapeHtml(formatINR(refundAmount, true))}</strong> has been processed for order <strong>${escapeHtml(order.orderNumber)}</strong>.`,
      bodyHtml,
      store,
    }),
    text: `${heading}\n\nRefund Amount: ${formatINR(refundAmount, true)}${options?.referenceId ? `\nReference ID: ${options.referenceId}` : ''}\nPlease allow 5-7 business days for settlement.\n\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderOrderCancelledEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
  options?: { reason?: string; cancelledBy?: 'customer' | 'staff' | 'system' },
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const reason = options?.reason?.trim() || order.returnRequest?.reason?.trim()
  const wasPaid = order.paymentStatus === 'paid' || order.paymentStatus === 'partially_refunded' || order.paymentStatus === 'refunded'

  const cancelNote = `
    <div style="margin-top:14px;padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;color:#92400e;">
      ${reason ? `<div><strong>Cancellation Reason:</strong> ${escapeHtml(reason)}</div>` : '<div>Your order has been cancelled and reserved inventory has been released.</div>'}
      ${wasPaid ? '<div style="margin-top:4px;">If a payment was captured, any eligible refund will be processed to your original payment method.</div>' : ''}
    </div>`

  const bodyHtml = [
    renderOrderMetaHtml(order),
    cancelNote,
    renderOrderItemsAndTotalsHtml(order),
    renderShippingAddressHtml(order.shippingAddress),
    renderActionButtonHtml('View Order Status', orderDetailUrl(store, order.orderNumber)),
  ].join('')

  return {
    subject: `Order Cancelled — ${order.orderNumber} | ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Order ${order.orderNumber} has been cancelled.`,
      badgeHtml: renderBadge('Cancelled', 'warning'),
      heading: 'Order Cancelled',
      introHtml: `Order <strong>${escapeHtml(order.orderNumber)}</strong> has been cancelled${options?.cancelledBy === 'customer' ? ' as requested' : ''}.`,
      bodyHtml,
      store,
    }),
    text: `Order Cancelled\n\nOrder ${order.orderNumber} has been cancelled.${reason ? `\nReason: ${reason}` : ''}\n\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderReturnUpdateEmail(
  order: EmailOrderSnapshot,
  storeInput?: Partial<EmailStoreContext>,
  options?: {
    returnStatus: 'requested' | 'approved' | 'rejected' | 'completed' | string
    reason?: string
    resolutionNote?: string
  },
): RenderedEmail {
  const store = normalizeStore(storeInput)
  const status = (options?.returnStatus || order.returnRequest?.status || 'requested').toLowerCase()
  const reason = options?.reason?.trim() || order.returnRequest?.reason?.trim()
  const resolutionNote = options?.resolutionNote?.trim() || order.returnRequest?.resolutionNote?.trim()

  const statusMeta: Record<string, { badge: string; tone: 'info' | 'success' | 'danger' | 'neutral'; heading: string; intro: string }> = {
    requested: {
      badge: 'Return Requested',
      tone: 'info',
      heading: 'Return Request Received',
      intro: `We have received your return request for order <strong>${escapeHtml(order.orderNumber)}</strong>. Our support team will review it within 1–2 business days.`,
    },
    approved: {
      badge: 'Return Approved',
      tone: 'success',
      heading: 'Return Request Approved',
      intro: `Your return request for order <strong>${escapeHtml(order.orderNumber)}</strong> has been approved.`,
    },
    rejected: {
      badge: 'Return Update',
      tone: 'danger',
      heading: 'Return Request Declined',
      intro: `Your return request for order <strong>${escapeHtml(order.orderNumber)}</strong> could not be approved under our return policy.`,
    },
    completed: {
      badge: 'Return Completed',
      tone: 'success',
      heading: 'Return Completed',
      intro: `Your return for order <strong>${escapeHtml(order.orderNumber)}</strong> has been completed and closed.`,
    },
  }
  const meta = statusMeta[status] || {
    badge: 'Return Update',
    tone: 'neutral' as const,
    heading: 'Return Request Updated',
    intro: `There is an update to your return request for order <strong>${escapeHtml(order.orderNumber)}</strong>.`,
  }

  const returnCard = `
    <div style="margin-top:14px;padding:12px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;color:#1e293b;">
      <div><strong>Return Status:</strong> ${escapeHtml(meta.badge)}</div>
      ${reason ? `<div style="margin-top:4px;"><strong>Customer Reason:</strong> ${escapeHtml(reason)}</div>` : ''}
      ${resolutionNote ? `<div style="margin-top:4px;"><strong>Support Note:</strong> ${escapeHtml(resolutionNote)}</div>` : ''}
    </div>`

  const bodyHtml = [
    renderOrderMetaHtml(order),
    returnCard,
    renderOrderItemsAndTotalsHtml(order),
    renderShippingAddressHtml(order.shippingAddress),
    renderActionButtonHtml('View Order & Return Status', orderDetailUrl(store, order.orderNumber)),
  ].join('')

  return {
    subject: `${meta.badge} — ${order.orderNumber} | ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `${meta.badge} for order ${order.orderNumber}.`,
      badgeHtml: renderBadge(meta.badge, meta.tone),
      heading: meta.heading,
      introHtml: meta.intro,
      bodyHtml,
      store,
    }),
    text: `${meta.heading}\n\nStatus: ${meta.badge}${reason ? `\nReason: ${reason}` : ''}${resolutionNote ? `\nNote: ${resolutionNote}` : ''}\n\n${renderOrderTextBlock(order, store)}`,
  }
}

export function renderCodOtpEmail(params: {
  code: string
  phone: string
  storeInput?: Partial<EmailStoreContext>
}): RenderedEmail {
  const store = normalizeStore(params.storeInput)
  const bodyHtml = `
    <div style="margin:18px 0;padding:18px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;text-align:center;">
      <div style="font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:0.08em;">Cash on Delivery Verification Code</div>
      <div style="margin-top:8px;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#0f172a;font-family:monospace;">${escapeHtml(params.code)}</div>
      <div style="margin-top:8px;font-size:12px;color:#64748b;">Valid for 10 minutes for mobile ${escapeHtml(params.phone)}.</div>
    </div>`
  return {
    subject: `${params.code} is your COD verification code — ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Use code ${params.code} to confirm your Cash on Delivery order.`,
      badgeHtml: renderBadge('COD Verification', 'info'),
      heading: 'Confirm Your COD Order',
      introHtml: `Enter the 6-digit verification code below at ${escapeHtml(store.storeName)} checkout.`,
      bodyHtml,
      store,
    }),
    text: `Your ${store.storeName} Cash on Delivery verification code is ${params.code} (valid for 10 minutes).`,
  }
}

export function renderAbandonedCartEmail(params: {
  items: Array<{ title: string; variantTitle?: string; price: number; quantity: number }>
  step: 1 | 2
  storeInput?: Partial<EmailStoreContext>
}): RenderedEmail {
  const store = normalizeStore(params.storeInput)
  const checkoutUrl = store.siteUrl ? `${store.siteUrl}/checkout` : null
  const listHtml = params.items
    .map(
      (i) =>
        `<li style="margin:6px 0;font-size:13px;color:#1e293b;"><strong>${escapeHtml(i.title)}</strong>${i.variantTitle ? ` (${escapeHtml(i.variantTitle)})` : ''} &times;${i.quantity} &mdash; ${escapeHtml(formatINR(i.price * i.quantity))}</li>`,
    )
    .join('')

  const bodyHtml = `
    <ul style="margin:14px 0;padding-left:18px;">${listHtml}</ul>
    <div style="margin-top:14px;padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;color:#92400e;">
      Use code <strong>NEXA10</strong> at checkout for 10% savings above ₹2,999 + free insured shipping.
    </div>
    ${renderActionButtonHtml('Resume Checkout', checkoutUrl)}`

  return {
    subject:
      params.step === 2
        ? `Still thinking it over? Your bag is waiting — ${store.storeName}`
        : `You left items in your bag — ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: 'Complete your order before limited-batch hardware sells out.',
      badgeHtml: renderBadge('Saved Bag', 'warning'),
      heading: params.step === 2 ? 'Your Curated Bag is Still Reserved' : 'Complete Your Order',
      introHtml: 'Your selected instruments are waiting in your bag with complimentary GST invoicing.',
      bodyHtml,
      store,
    }),
    text: `You left items in your ${store.storeName} bag:\n${params.items.map((i) => `- ${i.title} x${i.quantity}`).join('\n')}\n${checkoutUrl ? `\nResume checkout: ${checkoutUrl}` : ''}`,
  }
}

export function renderReviewRequestEmail(params: {
  orderNumber: string
  customerName?: string
  items: Array<{ titleSnapshot: string; slug?: string }>
  storeInput?: Partial<EmailStoreContext>
}): RenderedEmail {
  const store = normalizeStore(params.storeInput)
  const primary = params.items[0]
  const reviewUrl = store.siteUrl
    ? primary?.slug
      ? `${store.siteUrl}/products/${encodeURIComponent(primary.slug)}#reviews`
      : `${store.siteUrl}/orders/${encodeURIComponent(params.orderNumber)}`
    : null

  const bodyHtml = `
    <div style="margin:14px 0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#1e293b;">
      ${params.items.map((i) => `<div>&bull; ${escapeHtml(i.titleSnapshot)}</div>`).join('')}
    </div>
    ${renderActionButtonHtml('Share Your Review', reviewUrl)}`

  return {
    subject: `How is your gear holding up? (${params.orderNumber}) — ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `Share a quick Verified Purchase review for order ${params.orderNumber}.`,
      badgeHtml: renderBadge('Verified Purchase', 'success'),
      heading: `Hi ${params.customerName || 'there'}, how are you enjoying your setup?`,
      introHtml: `It has been a week since order <strong>${escapeHtml(params.orderNumber)}</strong> arrived. Your feedback helps fellow builders across India choose with confidence.`,
      bodyHtml,
      store,
    }),
    text: `How is your ${store.storeName} order (${params.orderNumber})?\n${reviewUrl ? `Leave a review: ${reviewUrl}` : ''}`,
  }
}

export function renderBackInStockEmail(params: {
  productTitle: string
  productSlug: string
  variantTitle?: string
  price: number
  storeInput?: Partial<EmailStoreContext>
}): RenderedEmail {
  const store = normalizeStore(params.storeInput)
  const productUrl = store.siteUrl ? `${store.siteUrl}/products/${encodeURIComponent(params.productSlug)}` : null
  const bodyHtml = `
    <div style="margin:14px 0;padding:14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;font-size:13px;color:#065f46;">
      <strong>${escapeHtml(params.productTitle)}</strong>${params.variantTitle ? ` (${escapeHtml(params.variantTitle)})` : ''} is back in stock at <strong>${escapeHtml(formatINR(params.price))}</strong>.
    </div>
    ${renderActionButtonHtml('Shop Now Before Batch Sells Out', productUrl)}`

  return {
    subject: `Back in Stock: ${params.productTitle} — ${store.storeName}`,
    html: wrapEmailLayout({
      preheader: `${params.productTitle} is ready to ship today.`,
      badgeHtml: renderBadge('Back In Stock', 'success'),
      heading: `${params.productTitle} is Back`,
      introHtml: 'You asked to be notified when inventory was replenished.',
      bodyHtml,
      store,
    }),
    text: `${params.productTitle} is back in stock at ${formatINR(params.price)}.${productUrl ? ` Shop now: ${productUrl}` : ''}`,
  }
}
