import fs from 'node:fs'
import path from 'node:path'
import { test as base, expect } from '@playwright/test'

export const QA_BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3100'
export const QA_CONTROL_URL = `http://127.0.0.1:${process.env.QA_CONTROL_PORT || 3101}`

export const AUTH_STATE_PATHS = {
  customer: path.resolve(process.cwd(), 'tests/.auth/customer.json'),
  customer2: path.resolve(process.cwd(), 'tests/.auth/customer2.json'),
  support_agent: path.resolve(process.cwd(), 'tests/.auth/support_agent.json'),
  inventory_manager: path.resolve(process.cwd(), 'tests/.auth/inventory_manager.json'),
  admin: path.resolve(process.cwd(), 'tests/.auth/admin.json'),
  super_admin: path.resolve(process.cwd(), 'tests/.auth/super_admin.json'),
} as const

export function readAuthFile(role: keyof typeof AUTH_STATE_PATHS): string {
  return AUTH_STATE_PATHS[role]
}

export async function resetTestState(): Promise<void> {
  const res = await fetch(`${QA_CONTROL_URL}/__qa/reset`, { method: 'POST' })
  if (!res.ok) {
    throw new Error(`QA reset failed (${res.status}): ${await res.text()}`)
  }
}

export async function queryTestState(params: {
  sku?: string
  orderNumber?: string
  slug?: string
  auditAction?: string
}) {
  const qs = new URLSearchParams()
  if (params.sku) qs.set('sku', params.sku)
  if (params.orderNumber) qs.set('orderNumber', params.orderNumber)
  if (params.slug) qs.set('slug', params.slug)
  if (params.auditAction) qs.set('auditAction', params.auditAction)
  const res = await fetch(`${QA_CONTROL_URL}/__qa/state?${qs.toString()}`)
  if (!res.ok) {
    throw new Error(`QA state query failed (${res.status})`)
  }
  return (await res.json()) as {
    ok: boolean
    variant?: { id: string; sku: string; stock: number; reserved_stock: number } | null
    variants: Array<{ id: string; sku: string; stock: number; reserved_stock: number }>
    order?: {
      id: string
      order_number: string
      status: string
      payment_status: string
      fulfillment_status: string
      grand_total: number
      coupon_code: string | null
      shipment_tracking_number: string | null
      shipment_carrier: string | null
    } | null
    orders: Array<Record<string, unknown>>
    payments: Array<{
      id: string
      provider: string
      status: string
      provider_payment_intent_id: string | null
      gateway_order_id: string | null
      gateway_payment_id: string | null
      refunded_amount: number | null
    }>
    reservations: Array<{ id: string; status: string; quantity: number; variant_id: string }>
    auditLogs: Array<{ id: string; action: string; summary: string }>
    product?: { id: string; slug: string; title: string; total_stock: number } | null
  }
}

export async function seedRazorpayPoll(
  razorpayOrderId: string,
  items: Array<{ id: string; status: string; amount: number; currency: string; error_description?: string }>,
) {
  const res = await fetch(`${QA_CONTROL_URL}/__qa/razorpay-poll-seed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ razorpayOrderId, items }),
  })
  if (!res.ok) {
    throw new Error(`seedRazorpayPoll failed (${res.status})`)
  }
}

export async function reconcileMissedWebhookControl(orderId: string, razorpayOrderId: string) {
  const res = await fetch(`${QA_CONTROL_URL}/__qa/reconcile-missed-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, razorpayOrderId }),
  })
  if (!res.ok) {
    throw new Error(`reconcileMissedWebhookControl failed (${res.status}): ${await res.text()}`)
  }
  return (await res.json()) as { ok: boolean; outcome: string }
}

export const test = base.extend<{
  allowExpected4xx: { enabled: boolean }
}>({
  allowExpected4xx: [{ enabled: false }, { option: true }],
  page: async ({ page, allowExpected4xx }, use) => {
    const pageErrors: string[] = []
    const consoleErrors: string[] = []
    const serverErrors: string[] = []

    page.on('pageerror', (err) => {
      pageErrors.push(err.message)
    })

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text()
        if (
          allowExpected4xx.enabled &&
          /Failed to load resource: the server responded with a status of 4\d\d/i.test(text)
        ) {
          return
        }
        consoleErrors.push(text)
      }
    })

    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`)
      }
    })

    await use(page)

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([])
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([])
    expect(serverErrors, `Server 5xx errors: ${serverErrors.join(' | ')}`).toEqual([])
  },
})

export { expect }
