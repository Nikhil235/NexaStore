'use client'

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string
  razorpay_order_id: string
  razorpay_signature: string
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string
    description?: string
    reason?: string
    metadata?: {
      order_id?: string
      payment_id?: string
    }
  }
}

interface RazorpayInstance {
  open: () => void
  on: (event: 'payment.failed', handler: (response: RazorpayFailureResponse) => void) => void
}

interface RazorpayOptions {
  key: string
  amount: number
  currency: 'INR'
  name: string
  description?: string
  order_id: string
  prefill?: {
    name?: string
    email?: string
    contact?: string
  }
  notes?: Record<string, string>
  theme?: { color?: string }
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>
  modal?: {
    ondismiss?: () => void | Promise<void>
  }
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance
  }
}

let scriptPromise: Promise<boolean> | null = null

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (window.Razorpay) return Promise.resolve(true)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true })
      existing.addEventListener('error', () => resolve(false), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(Boolean(window.Razorpay))
    script.onerror = () => {
      scriptPromise = null
      resolve(false)
    }
    document.body.appendChild(script)
  })

  return scriptPromise
}

export async function openRazorpayCheckout(params: {
  keyId: string
  razorpayOrderId: string
  amountPaise: number
  orderNumber: string
  prefill?: {
    name?: string
    email?: string
    contact?: string
  }
  onSuccess: (response: RazorpaySuccessResponse) => void | Promise<void>
  onFailure: (reason: string) => void | Promise<void>
  onDismiss: () => void | Promise<void>
}): Promise<boolean> {
  const loaded = await loadRazorpayScript()
  if (!loaded || !window.Razorpay) {
    return false
  }

  let settled = false
  const rzp = new window.Razorpay({
    key: params.keyId,
    amount: params.amountPaise,
    currency: 'INR',
    name: 'NexaStore India',
    description: `Order ${params.orderNumber}`,
    order_id: params.razorpayOrderId,
    prefill: params.prefill,
    notes: { orderNumber: params.orderNumber },
    theme: { color: '#111110' },
    handler: async (response) => {
      settled = true
      await params.onSuccess(response)
    },
    modal: {
      ondismiss: async () => {
        if (!settled) {
          await params.onDismiss()
        }
      },
    },
  })

  rzp.on('payment.failed', async (resp) => {
    settled = true
    const reason =
      resp?.error?.description || resp?.error?.reason || 'Razorpay payment authorization failed'
    await params.onFailure(reason)
  })

  rzp.open()
  return true
}
