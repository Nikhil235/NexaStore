import { formatINR } from './pricing'

export interface PdfInvoiceOrder {
  orderNumber: string
  invoiceNumber: string
  creditNoteNumber?: string | null
  placedAt: string
  email: string
  phone: string
  buyerGstin?: string | null
  paymentMethod: string
  paymentStatus: string
  gstType?: string | null
  subtotal: number
  discountTotal?: number
  couponCode?: string | null
  storeCreditApplied?: number
  giftCardApplied?: number
  giftCardCode?: string | null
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
    line1?: string
    line2?: string
    city?: string
    state?: string
    pincode?: string
  }
  billingAddress?: {
    fullName?: string
    line1?: string
    line2?: string
    city?: string
    state?: string
    pincode?: string
  }
  items?: Array<{
    titleSnapshot: string
    variantTitleSnapshot?: string
    sku: string
    hsnCode: string
    gstRate: number
    quantity: number
    unitPriceSnapshot: number
    lineTotal: number
  }>
}

function escapePdfText(input: string): string {
  // Replace rupee symbol with ASCII "INR " for WinAnsi Type1 Helvetica compatibility
  const normalized = input.replace(/₹/g, 'INR ').replace(/[^\x20-\x7E]/g, ' ')
  return normalized.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function formatPdfMoney(n: number): string {
  return formatINR(n).replace(/₹/g, 'INR ')
}

export function buildGstInvoicePdfBuffer(
  order: PdfInvoiceOrder,
  store: {
    storeName: string
    storeGstin: string
    warehouseAddress: string
  },
  docType: 'invoice' | 'credit_note' = 'invoice',
): Buffer {
  const lines: string[] = []
  let y = 795

  const drawText = (text: string, x: number, size = 10, bold = false) => {
    lines.push('BT')
    lines.push(`/${bold ? 'F2' : 'F1'} ${size} Tf`)
    lines.push(`1 0 0 1 ${x} ${y} Tm`)
    lines.push(`(${escapePdfText(text)}) Tj`)
    lines.push('ET')
  }

  const drawRule = (yPos: number) => {
    lines.push(`0.75 w 0.85 0.85 0.85 RG 40 ${yPos} m 555 ${yPos} l S 0 0 0 RG`)
  }

  const isCreditNote = docType === 'credit_note'
  drawText(
    isCreditNote
      ? 'GST CREDIT NOTE (ORIGINAL FOR RECIPIENT)'
      : 'TAX INVOICE (ORIGINAL FOR RECIPIENT)',
    40,
    9,
    true,
  )
  y -= 20
  drawText(`${store.storeName || 'NexaStore'} Retail Pvt. Ltd.`, 40, 16, true)
  y -= 15
  drawText(store.warehouseAddress || 'Bengaluru, Karnataka, India', 40, 9, false)
  y -= 13
  drawText(`Supplier GSTIN: ${store.storeGstin || '29AABCN4821K1Z5'}`, 40, 9, true)

  // Header metadata on right
  const rightX = 360
  let savedY = y
  y = 775
  drawText(
    isCreditNote
      ? `Credit Note: ${order.creditNoteNumber || `NX-CN-${order.orderNumber.slice(-6)}`}`
      : `Invoice No: ${order.invoiceNumber}`,
    rightX,
    9,
    true,
  )
  y -= 14
  drawText(`Ref Invoice: ${order.invoiceNumber}`, rightX, 9, false)
  y -= 14
  drawText(`Order No: ${order.orderNumber}`, rightX, 9, false)
  y -= 14
  drawText(
    `Date: ${new Date(order.placedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    rightX,
    9,
    false,
  )
  y = Math.min(savedY, y) - 14
  drawRule(y)
  y -= 16

  const ship = order.shippingAddress ?? {}
  const bill = order.billingAddress?.line1 ? order.billingAddress : ship
  savedY = y

  drawText('SHIP TO:', 40, 9, true)
  y -= 13
  drawText(ship.fullName || 'Customer', 40, 9, true)
  y -= 12
  drawText(`${ship.line1 || ''}${ship.line2 ? `, ${ship.line2}` : ''}`.slice(0, 52), 40, 9, false)
  y -= 12
  drawText(`${ship.city || ''}, ${ship.state || ''} - ${ship.pincode || ''}`, 40, 9, false)
  y -= 12
  drawText(`Email: ${order.email} | Phone: ${order.phone}`, 40, 8, false)
  const leftBottom = y

  y = savedY
  drawText('BILL TO & GST DETAILS:', 320, 9, true)
  y -= 13
  drawText(bill.fullName || ship.fullName || 'Customer', 320, 9, true)
  y -= 12
  drawText(`${bill.line1 || ''}${bill.line2 ? `, ${bill.line2}` : ''}`.slice(0, 44), 320, 9, false)
  y -= 12
  drawText(`${bill.city || ''}, ${bill.state || ''} - ${bill.pincode || ''}`, 320, 9, false)
  y -= 12
  drawText(`Buyer GSTIN: ${order.buyerGstin || 'Unregistered / B2C'}`, 320, 8, Boolean(order.buyerGstin))

  y = Math.min(leftBottom, y) - 16
  drawRule(y)
  y -= 15

  // Table header
  drawText('ITEM / SKU', 40, 8, true)
  drawText('HSN', 275, 8, true)
  drawText('QTY', 330, 8, true)
  drawText('GST%', 370, 8, true)
  drawText('UNIT PRICE', 420, 8, true)
  drawText('TOTAL', 500, 8, true)
  y -= 6
  drawRule(y)
  y -= 14

  const items = Array.isArray(order.items) ? order.items : []
  for (const item of items.slice(0, 12)) {
    const label = `${item.titleSnapshot} (${item.variantTitleSnapshot || item.sku})`.slice(0, 44)
    drawText(label, 40, 8.5, false)
    drawText(item.hsnCode || '8518', 275, 8.5, false)
    drawText(String(item.quantity), 335, 8.5, false)
    drawText(`${item.gstRate}%`, 372, 8.5, false)
    drawText(formatPdfMoney(item.unitPriceSnapshot), 420, 8.5, false)
    drawText(formatPdfMoney(item.lineTotal), 500, 8.5, true)
    y -= 15
    if (y < 180) break
  }

  y -= 6
  drawRule(y)
  y -= 16

  const summaryRows: Array<[string, string, boolean?]> = [
    ['Subtotal (Taxable + GST)', formatPdfMoney(order.subtotal)],
    ...(order.discountTotal && order.discountTotal > 0
      ? [[`Coupon Discount (${order.couponCode || 'PROMO'})`, `-${formatPdfMoney(order.discountTotal)}`] as [string, string]]
      : []),
    ['Taxable Value', formatPdfMoney(order.taxableAmount)],
    ...(order.gstType === 'intra_state'
      ? [
          ['CGST', formatPdfMoney(order.cgstTotal)] as [string, string],
          ['SGST', formatPdfMoney(order.sgstTotal)] as [string, string],
        ]
      : [['IGST', formatPdfMoney(order.igstTotal)] as [string, string]]),
    ['Shipping', order.shippingTotal === 0 ? 'FREE' : formatPdfMoney(order.shippingTotal)],
    ...(order.codFee > 0 ? [['COD Handling Fee', formatPdfMoney(order.codFee)] as [string, string]] : []),
    ...(order.storeCreditApplied && order.storeCreditApplied > 0
      ? [['Store Credit Applied', `-${formatPdfMoney(order.storeCreditApplied)}`] as [string, string]]
      : []),
    ...(order.giftCardApplied && order.giftCardApplied > 0
      ? [
          [`Gift Card (${order.giftCardCode || 'GC'})`, `-${formatPdfMoney(order.giftCardApplied)}`] as [
            string,
            string,
          ],
        ]
      : []),
    [isCreditNote ? 'Total Credit Value' : 'Grand Total (INR)', formatPdfMoney(order.grandTotal), true],
  ]

  for (const [label, val, bold] of summaryRows) {
    drawText(label, 330, bold ? 10 : 8.5, Boolean(bold))
    drawText(val, 490, bold ? 10 : 8.5, Boolean(bold))
    y -= bold ? 18 : 13
  }

  y -= 10
  drawText(
    `Payment Method: ${order.paymentMethod.toUpperCase()} | Status: ${order.paymentStatus.toUpperCase()}`,
    40,
    8,
    false,
  )
  y -= 12
  drawText(
    'This is a computer-generated GST tax document compliant with Indian GST Rules. No physical signature required.',
    40,
    8,
    false,
  )

  const contentStream = lines.join('\n')
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ]

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += obj
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`

  return Buffer.from(pdf, 'utf8')
}
