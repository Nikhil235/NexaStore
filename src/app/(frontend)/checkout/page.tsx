'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Banknote,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Tag,
  Truck,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { useStorefront } from '@/components/providers/storefront-provider'
import { trackEcommerceEvent } from '@/lib/commerce/analytics-client'
import { openRazorpayCheckout } from '@/lib/commerce/razorpay-client'
import {
  INDIAN_STATES,
  computeCheckoutTotals,
  formatINR,
  type CheckoutQuoteResult,
} from '@/lib/commerce/pricing'
import { readStoredAttribution } from '@/lib/commerce/utm'

interface ClientCheckoutPayload {
  provider: 'demo_gateway' | 'razorpay' | 'stripe' | 'cod'
  keyId: string | null
  razorpayOrderId: string | null
  clientSecret: string | null
  amountPaise: number
  currency: 'INR'
  orderNumber: string
  demoEnabled: boolean
}

function CheckoutContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const retryOrderParam = searchParams.get('retryOrder')?.trim().toUpperCase() || ''
  const retryEmailParam = searchParams.get('email')?.trim() || ''
  const { user, cart, cartLoading, clearCartOptimistic, refreshCart, applyCoupon, removeCoupon } = useStorefront()

  const [shippingMethod, setShippingMethod] = useState<'standard' | 'express'>('standard')
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking' | 'cod'>('upi')

  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [buyerGstin, setBuyerGstin] = useState('')
  const [fullName, setFullName] = useState('')
  const [line1, setLine1] = useState('')
  const [line2, setLine2] = useState('')
  const [landmark, setLandmark] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('Karnataka')
  const [pincode, setPincode] = useState('')
  const [couponInput, setCouponInput] = useState('')
  const [publicOffers, setPublicOffers] = useState<
    Array<{ code: string; description: string; type: 'percentage' | 'fixed'; value: number }>
  >([])
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(true)
  const [billFullName, setBillFullName] = useState('')
  const [billPhone, setBillPhone] = useState('')
  const [billLine1, setBillLine1] = useState('')
  const [billLine2, setBillLine2] = useState('')
  const [billCity, setBillCity] = useState('')
  const [billState, setBillState] = useState('Karnataka')
  const [billPincode, setBillPincode] = useState('')
  const [pincodeMetaMsg, setPincodeMetaMsg] = useState<string | null>(null)
  const lastAutoCityRef = useRef('')
  const [availableStoreCredit, setAvailableStoreCredit] = useState(0)
  const [applyStoreCredit, setApplyStoreCredit] = useState(false)
  const [giftCardInput, setGiftCardInput] = useState('')
  const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; balance: number } | null>(null)
  const [checkingGiftCard, setCheckingGiftCard] = useState(false)
  const [codOtpToken, setCodOtpToken] = useState('')
  const [codOtpCode, setCodOtpCode] = useState('')

  // Rotate idempotency key when checkout payload signature changes so edited bags/credits create fresh orders
  const cartFingerprint = `${(cart?.items ?? []).map((i) => `${i.variantId}:${i.quantity}`).join('|')}::${cart?.quote?.couponCode ?? ''}::${shippingMethod}::${paymentMethod}::${applyStoreCredit ? '1' : '0'}::${appliedGiftCard?.code ?? ''}::${buyerGstin.trim()}::${billingSameAsShipping ? '1' : '0'}::${billPincode.trim()}::${pincode.trim()}::${codOtpToken}`
  const [idempotencyKey, setIdempotencyKey] = useState('')
  const rotateIdempotencyKey = () => {
    setIdempotencyKey(`nx_chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`)
  }
  useEffect(() => {
    rotateIdempotencyKey()
  }, [cartFingerprint])
  const [sendingCodOtp, setSendingCodOtp] = useState(false)
  const [showGstinField, setShowGstinField] = useState(false)
  const [showAddressExtras, setShowAddressExtras] = useState(false)
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false)
  const [liveQuote, setLiveQuote] = useState<CheckoutQuoteResult | null>(null)
  const [shippingConfig, setShippingConfig] = useState<{
    freeShippingThreshold: number
    standardShippingFee: number
    expressShippingFee: number
    standardEtaDays: string
    expressEtaDays: string
    codEnabled: boolean
    codFee: number
    codMinOrder: number
    codMaxOrder: number
    allowGuestCheckout: boolean
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Interactive Test Payment Gateway Modal state (active when DEMO_PAYMENTS=true)
  const [pendingOrder, setPendingOrder] = useState<{
    orderNumber: string
    grandTotal: number
    paymentMethod: string
    providerPaymentIntentId: string
  } | null>(null)
  const [failedGatewayOrder, setFailedGatewayOrder] = useState<{
    orderNumber: string
    grandTotal: number
    message: string
  } | null>(null)
  const [retryingGateway, setRetryingGateway] = useState(false)
  const [retryGuestEmailRequired, setRetryGuestEmailRequired] = useState(false)
  const [retryGuestEmailInput, setRetryGuestEmailInput] = useState('')
  const [retryLookupLoading, setRetryLookupLoading] = useState(false)
  const [upiVpa, setUpiVpa] = useState('name@upi')
  const [confirmingPayment, setConfirmingPayment] = useState(false)

  const loadOrderForRetry = async (targetOrderNumber: string, lookupEmail?: string) => {
    setRetryLookupLoading(true)
    try {
      const effectiveEmail = (lookupEmail ?? retryEmailParam ?? user?.email ?? '').trim()
      const url = `/api/orders/${encodeURIComponent(targetOrderNumber)}${
        effectiveEmail ? `?email=${encodeURIComponent(effectiveEmail)}` : ''
      }`
      const res = await fetch(url, { cache: 'no-store' })
      if (res.status === 401 || res.status === 403) {
        setRetryGuestEmailRequired(true)
        return
      }
      const json = await res.json()
      if (!res.ok || !json?.success || !json.data?.order) {
        if (lookupEmail) {
          toast.error(json?.error?.message || 'Unable to verify order email for retry.')
        }
        return
      }
      const fetchedOrder = json.data.order as {
        orderNumber: string
        email?: string
        grandTotal?: number
        status?: string
        paymentStatus?: string
        paymentMethod?: string
      }
      const eligible =
        fetchedOrder.paymentMethod !== 'cod' &&
        (fetchedOrder.status === 'pending_payment' || fetchedOrder.status === 'payment_failed') &&
        fetchedOrder.paymentStatus !== 'paid'

      setRetryGuestEmailRequired(false)
      if (fetchedOrder.email) {
        setEmail((prev) => prev || String(fetchedOrder.email))
      }
      if (
        fetchedOrder.paymentMethod === 'upi' ||
        fetchedOrder.paymentMethod === 'card' ||
        fetchedOrder.paymentMethod === 'netbanking'
      ) {
        setPaymentMethod(fetchedOrder.paymentMethod)
      }

      if (!eligible) {
        toast.info(`Order ${fetchedOrder.orderNumber} is already paid or closed.`)
        router.replace(
          `/order-confirmation/${encodeURIComponent(fetchedOrder.orderNumber)}${
            fetchedOrder.email ? `?email=${encodeURIComponent(fetchedOrder.email)}` : ''
          }`,
        )
        return
      }

      setFailedGatewayOrder({
        orderNumber: fetchedOrder.orderNumber,
        grandTotal: Number(fetchedOrder.grandTotal ?? 0),
        message:
          'Resume and complete payment for this order. Inventory will be re-reserved automatically when you click Retry Payment.',
      })
    } finally {
      setRetryLookupLoading(false)
    }
  }

  useEffect(() => {
    if (!retryOrderParam) return
    if (retryEmailParam) {
      setEmail((prev) => prev || retryEmailParam)
      setRetryGuestEmailInput((prev) => prev || retryEmailParam)
    }
    void loadOrderForRetry(retryOrderParam, retryEmailParam || user?.email)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryOrderParam, retryEmailParam, user?.email])

  // Pre-fill signed-in customer's default Indian address & GSTIN
  useEffect(() => {
    if (!user) return
    setEmail((prev) => prev || user.email)
    setPhone((prev) => prev || user.phone || '')
    setBuyerGstin((prev) => prev || user.gstin || '')
    setFullName((prev) => prev || user.name)
    const defAddr =
      user.addresses.find((a) => a.isDefaultShipping) ?? user.addresses[0]
    if (defAddr && !line1) {
      setFullName(defAddr.fullName)
      setPhone(defAddr.phone)
      setLine1(defAddr.line1)
      setLine2(defAddr.line2 ?? '')
      setLandmark(defAddr.landmark ?? '')
      setCity(defAddr.city)
      setState(defAddr.state)
      setPincode(defAddr.pincode)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // Recompute live server-side GST/Shipping/COD quote whenever state, pincode, method, or cart changes
  useEffect(() => {
    if (!cart || cart.items.length === 0) return
    const controller = new AbortController()
    const run = async () => {
      try {
        const res = await fetch('/api/checkout/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            shippingState: state,
            pincode,
            shippingMethod,
            paymentMethod,
          }),
        })
        const json = await res.json()
        if (json.success && json.data?.cart?.quote) {
          setLiveQuote(json.data.cart.quote)
        }
        if (json.success && json.data?.shippingConfig) {
          setShippingConfig(json.data.shippingConfig)
        }
      } catch {
        // Aborted
      }
    }
    void run()
    return () => controller.abort()
  }, [cart, state, pincode, shippingMethod, paymentMethod])

  // Load public coupon offers & signed-in user's Store Credit balance + track begin_checkout
  useEffect(() => {
    fetch('/api/coupons/public')
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && Array.isArray(j.data?.coupons)) setPublicOffers(j.data.coupons)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!cart || cart.items.length === 0) return
    trackEcommerceEvent('begin_checkout', {
      currency: 'INR',
      value: cart.quote?.grandTotal ?? 0,
      items: cart.items.map((i) => ({
        id: i.variantId,
        name: i.productTitle,
        price: i.unitPrice,
        quantity: i.quantity,
      })),
    })
  }, [cart?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) {
      setAvailableStoreCredit(0)
      setApplyStoreCredit(false)
      return
    }
    fetch('/api/account/rewards', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.success) setAvailableStoreCredit(Number(j.data?.storeCreditBalance ?? 0))
      })
      .catch(() => {})
  }, [user])

  // Auto-fill City & State from 6-digit Indian pincode
  useEffect(() => {
    const clean = pincode.trim()
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setPincodeMetaMsg(null)
      return
    }
    const controller = new AbortController()
    fetch(`/api/serviceability?pincode=${encodeURIComponent(clean)}`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((j) => {
        if (!j?.success || !j.data) return
        if (j.data.city) {
          setCity((prev) => (!prev || prev === lastAutoCityRef.current ? j.data.city : prev))
          lastAutoCityRef.current = j.data.city
        }
        if (j.data.state && INDIAN_STATES.includes(j.data.state)) {
          setState(j.data.state)
        }
        if (j.data.serviceable) {
          setPincodeMetaMsg(
            `${j.data.city ? `${j.data.city}, ${j.data.state} · ` : ''}${j.data.carrier} · ${j.data.standardEta}`,
          )
        } else {
          setPincodeMetaMsg(j.data.message || 'Unserviceable pincode.')
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [pincode])

  // Debounce-save email/phone on active cart for abandoned checkout recovery
  useEffect(() => {
    const cleanEmail = email.trim()
    if (!cleanEmail.includes('@') || !cart || cart.items.length === 0) return
    const t = setTimeout(() => {
      fetch('/api/cart', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          phone: phone.trim() || undefined,
        }),
      }).catch(() => {})
    }, 800)
    return () => clearTimeout(t)
  }, [email, phone, cart])

  const quote = liveQuote ?? cart?.quote ?? null
  const checkoutTotals = useMemo(
    () =>
      computeCheckoutTotals({
        grandTotal: quote?.grandTotal ?? 0,
        discountTotal: quote?.discountTotal ?? 0,
        shippingTotal: quote?.shippingTotal ?? 0,
        shippingMethod,
        standardShippingFee: shippingConfig?.standardShippingFee ?? quote?.standardShippingFee ?? 149,
        availableStoreCredit,
        applyStoreCredit,
        giftCardBalance: appliedGiftCard?.balance ?? 0,
      }),
    [quote, shippingMethod, shippingConfig, availableStoreCredit, applyStoreCredit, appliedGiftCard],
  )

  const selectSavedAddress = (idx: number) => {
    const a = user?.addresses?.[idx]
    if (!a) return
    setFullName(a.fullName)
    setPhone(a.phone)
    setLine1(a.line1)
    setLine2(a.line2 ?? '')
    setLandmark(a.landmark ?? '')
    setCity(a.city)
    setState(a.state)
    setPincode(a.pincode)
    toast.success(`Selected ${a.label || 'saved'} address (${a.state})`)
  }

  const launchRazorpayModal = async (
    checkoutCfg: ClientCheckoutPayload,
    orderNumber: string,
    grandTotal: number,
  ) => {
    const publicKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || checkoutCfg.keyId
    if (!publicKeyId || !checkoutCfg.razorpayOrderId) {
      toast.error('Razorpay configuration is incomplete on the server.')
      return
    }
    const opened = await openRazorpayCheckout({
      keyId: publicKeyId,
      razorpayOrderId: checkoutCfg.razorpayOrderId,
      amountPaise: checkoutCfg.amountPaise,
      orderNumber,
      prefill: {
        name: fullName || user?.name || '',
        email,
        contact: phone,
      },
      onSuccess: async (resp) => {
        setConfirmingPayment(true)
        try {
          const verifyRes = await fetch('/api/checkout/payments/razorpay/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderNumber,
              ...resp,
            }),
          })
          const verifyJson = await verifyRes.json()
          if (!verifyRes.ok || !verifyJson.success) {
            const msg = verifyJson?.error?.message || 'Razorpay signature verification failed.'
            setFailedGatewayOrder({ orderNumber, grandTotal, message: msg })
            toast.error(msg)
            return
          }
          setFailedGatewayOrder(null)
          clearCartOptimistic()
          void refreshCart()
          toast.success(`Payment verified! Order ${orderNumber} confirmed.`)
          router.push(`/order-confirmation/${orderNumber}?email=${encodeURIComponent(email)}`)
        } finally {
          setConfirmingPayment(false)
        }
      },
      onFailure: async (reason) => {
        await fetch('/api/checkout/payments/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderNumber, email, mode: 'failed', reason }),
        }).catch(() => null)
        rotateIdempotencyKey()
        setFailedGatewayOrder({ orderNumber, grandTotal, message: reason })
        toast.error(reason)
      },
      onDismiss: async () => {
        await fetch('/api/checkout/payments/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderNumber, email, mode: 'cancelled' }),
        }).catch(() => null)
        rotateIdempotencyKey()
        setFailedGatewayOrder({
          orderNumber,
          grandTotal,
          message: 'Payment window closed before authorization. Your bag items are preserved.',
        })
        toast.info('Payment cancelled. You can retry anytime or edit your bag.')
      },
    })
    if (!opened) {
      toast.error('Could not load Razorpay Checkout script. Please check your network and retry.')
    }
  }

  const handleRetryRazorpay = async () => {
    if (!failedGatewayOrder) return
    setRetryingGateway(true)
    try {
      const retryKey = `nx_rty_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
      const res = await fetch('/api/checkout/payments/retry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': retryKey,
        },
        body: JSON.stringify({
          orderNumber: failedGatewayOrder.orderNumber,
          email,
          idempotencyKey: retryKey,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Unable to retry payment.')
        return
      }
      const checkoutCfg = json.data.checkout as ClientCheckoutPayload | null
      if (checkoutCfg?.provider === 'razorpay') {
        setFailedGatewayOrder(null)
        await launchRazorpayModal(
          checkoutCfg,
          failedGatewayOrder.orderNumber,
          failedGatewayOrder.grandTotal,
        )
      } else if (checkoutCfg?.provider === 'demo_gateway' && checkoutCfg.demoEnabled) {
        setFailedGatewayOrder(null)
        setPendingOrder({
          orderNumber: failedGatewayOrder.orderNumber,
          grandTotal: failedGatewayOrder.grandTotal,
          paymentMethod,
          providerPaymentIntentId: json.data.payment?.providerPaymentIntentId || 'nxpay_intent',
        })
      }
    } finally {
      setRetryingGateway(false)
    }
  }

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cart || cart.items.length === 0) return
    setSubmitting(true)
    setFailedGatewayOrder(null)
    try {
      const res = await fetch('/api/checkout/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          idempotencyKey,
          email,
          phone,
          buyerGstin: buyerGstin.trim() || '',
          shippingAddress: {
            label: 'Checkout',
            fullName,
            phone,
            line1,
            line2,
            landmark,
            city,
            state,
            pincode,
            country: 'India',
          },
          billingSameAsShipping,
          ...(!billingSameAsShipping
            ? {
                billingAddress: {
                  label: 'Billing',
                  fullName: billFullName || fullName,
                  phone: billPhone || phone,
                  line1: billLine1 || line1,
                  line2: billLine2 || '',
                  landmark: '',
                  city: billCity || city,
                  state: billState || state,
                  pincode: billPincode || pincode,
                  country: 'India',
                },
              }
            : {}),
          shippingMethod,
          paymentMethod,
          couponCode: quote?.couponCode ?? null,
          applyStoreCredit,
          giftCardCode: appliedGiftCard?.code ?? null,
          codOtpCode: codOtpCode.trim() || undefined,
          codOtpToken: codOtpToken || undefined,
          attribution: readStoredAttribution(),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        const firstDetail = json?.error?.details
          ? Object.values(json.error.details as Record<string, string[]>)[0]?.[0]
          : null
        toast.error(firstDetail || json?.error?.message || 'Unable to create order.')
        return
      }

      const order = json.data.order
      const payment = json.data.payment
      const checkoutCfg = json.data.checkout as ClientCheckoutPayload | null

      if (paymentMethod === 'cod' || order.paymentStatus === 'paid') {
        clearCartOptimistic()
        void refreshCart()
        trackEcommerceEvent('purchase', {
          currency: 'INR',
          value: Number(order.grandTotal ?? 0),
          orderNumber: order.orderNumber,
        })
        toast.success(
          order.paymentStatus === 'paid'
            ? `Order ${order.orderNumber} paid via Store Credit / Gift Card!`
            : `COD Order ${order.orderNumber} confirmed!`,
        )
        router.push(`/order-confirmation/${order.orderNumber}?email=${encodeURIComponent(email)}`)
        return
      }

      if (checkoutCfg?.provider === 'razorpay') {
        await launchRazorpayModal(checkoutCfg, order.orderNumber, order.grandTotal)
        return
      }

      if (checkoutCfg?.provider === 'demo_gateway' && checkoutCfg.demoEnabled) {
        setPendingOrder({
          orderNumber: order.orderNumber,
          grandTotal: order.grandTotal,
          paymentMethod,
          providerPaymentIntentId: payment?.providerPaymentIntentId || 'nxpay_intent',
        })
        return
      }

      toast.error('Online payment gateway is not configured for client checkout.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmTestPayment = async (outcome: 'succeed' | 'fail') => {
    if (!pendingOrder) return
    setConfirmingPayment(true)
    try {
      const res = await fetch('/api/checkout/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: pendingOrder.orderNumber,
          email,
          outcome,
          upiId: paymentMethod === 'upi' ? upiVpa : undefined,
          cardLast4: paymentMethod === 'card' ? '4242' : undefined,
          bankName: paymentMethod === 'netbanking' ? 'HDFC Bank' : undefined,
          failureReason: outcome === 'fail' ? 'Simulated bank authorization decline' : undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Payment reconciliation failed.')
        return
      }
      if (outcome === 'fail') {
        toast.error('Payment failed — reserved stock released. You may retry on the order page.')
      } else {
        clearCartOptimistic()
        void refreshCart()
        toast.success(`Payment verified! Order ${pendingOrder.orderNumber} confirmed.`)
      }
      router.push(
        `/order-confirmation/${pendingOrder.orderNumber}?email=${encodeURIComponent(email)}`,
      )
    } finally {
      setConfirmingPayment(false)
    }
  }

  const codEligible = useMemo(() => quote?.codEligibility?.eligible ?? false, [quote])

  if (cartLoading || (retryLookupLoading && !failedGatewayOrder && !retryGuestEmailRequired)) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="text-sm text-muted">Preparing secure checkout…</p>
      </section>
    )
  }

  if (retryGuestEmailRequired && retryOrderParam && !failedGatewayOrder) {
    return (
      <section className="mx-auto max-w-lg px-4 py-16 sm:px-6">
        <div className="rounded-3xl border border-hairline bg-surface p-8">
          <p className="font-mono text-[11px] tracking-[0.2em] text-bronze uppercase">
            Resume Payment · {retryOrderParam}
          </p>
          <h1 className="mt-2 font-display text-3xl text-ink">Verify Your Checkout Email</h1>
          <p className="mt-2 text-xs text-muted">
            Enter the email address used when placing order{' '}
            <span className="font-mono text-ink">{retryOrderParam}</span> to retry payment securely.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void loadOrderForRetry(retryOrderParam, retryGuestEmailInput)
            }}
            className="mt-6 space-y-4"
          >
            <input
              type="email"
              required
              value={retryGuestEmailInput}
              onChange={(e) => setRetryGuestEmailInput(e.target.value)}
              placeholder="checkout.email@example.in"
              aria-label="Checkout email address"
              className="w-full rounded-xl border border-hairline bg-canvas px-4 py-2.5 text-xs text-ink focus:border-ink focus:outline-none"
            />
            <button
              type="submit"
              disabled={retryLookupLoading}
              className="w-full rounded-full bg-ink py-3 text-xs font-medium text-canvas disabled:opacity-50"
            >
              {retryLookupLoading ? 'Verifying…' : 'Load Order for Payment Retry'}
            </button>
          </form>
        </div>
      </section>
    )
  }

  const hasCartItems = Boolean(cart && cart.items.length > 0)

  if (!pendingOrder && !failedGatewayOrder && !hasCartItems) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-display text-4xl text-ink">Your bag is empty</h1>
        <p className="mt-2 text-xs text-muted">Add products to your bag before checking out.</p>
        <Link
          href="/products"
          className="mt-6 inline-block rounded-full bg-ink px-6 py-3 text-xs font-medium text-canvas"
        >
          Browse Products
        </Link>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-6 border-b border-hairline pb-5 sm:mb-8 sm:pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
              Checkout
            </p>
            <h1 className="mt-1 font-display text-3xl text-ink sm:text-5xl">Shipping &amp; Payment</h1>
          </div>
          {!user && (
            <p className="text-xs text-muted">
              Guest checkout enabled ·{' '}
              <Link href="/login?redirect=/checkout" className="font-medium text-bronze underline">
                Sign in
              </Link>{' '}
            to use saved Indian addresses
          </p>
        )}
        </div>
      </div>

      {hasCartItems && (
        <div className="mb-6 rounded-2xl border border-hairline bg-surface lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((o) => !o)}
            aria-expanded={mobileSummaryOpen}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <div>
              <p className="text-xs font-medium text-ink">
                {mobileSummaryOpen ? 'Hide order summary' : 'Show order summary'} ·{' '}
                <span className="font-mono text-muted">({cart?.itemCount ?? 0} items)</span>
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {quote?.gstType === 'intra_state'
                  ? 'Intra-State GST (CGST + SGST)'
                  : `Inter-State GST (${state})`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-semibold tabular-nums text-ink">
                {formatINR(checkoutTotals.netPayable)}
              </span>
              <ChevronDown
                className={`h-4 w-4 text-muted transition-transform duration-150 ${
                  mobileSummaryOpen ? 'rotate-180' : ''
                }`}
              />
            </div>
          </button>
          {mobileSummaryOpen && (
            <div className="border-t border-hairline px-4 py-3 text-xs">
              <ul className="divide-y divide-hairline">
                {(cart?.items ?? []).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{item.productTitle}</p>
                      <p className="text-[11px] text-muted">
                        {item.variantTitle} × {item.quantity}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono tabular-nums text-ink">
                      {formatINR(item.unitPrice * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
              {quote && (
                <div className="mt-2 space-y-1 border-t border-hairline pt-2 text-[11px] text-muted">
                  <div className="flex justify-between">
                    <span>Shipping</span>
                    <span className="font-mono text-ink">
                      {quote.shippingTotal === 0 ? 'FREE' : formatINR(quote.shippingTotal)}
                    </span>
                  </div>
                  {quote.discountTotal > 0 && (
                    <div className="flex justify-between text-sage">
                      <span>Discount ({quote.couponCode})</span>
                      <span className="font-mono">-{formatINR(quote.discountTotal)}</span>
                    </div>
                  )}
                  {checkoutTotals.giftCardApplied > 0 && appliedGiftCard && (
                    <div className="flex justify-between text-sage">
                      <span>Gift Card ({appliedGiftCard.code})</span>
                      <span className="font-mono">-{formatINR(checkoutTotals.giftCardApplied)}</span>
                    </div>
                  )}
                  {checkoutTotals.storeCreditApplied > 0 && (
                    <div className="flex justify-between text-sage">
                      <span>Store Credit</span>
                      <span className="font-mono">-{formatINR(checkoutTotals.storeCreditApplied)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-ink">
                    <span>Total Payable (incl. GST)</span>
                    <span className="font-mono tabular-nums">{formatINR(checkoutTotals.netPayable)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {failedGatewayOrder && (
        <div className="mb-8 rounded-2xl border border-amber-400/50 bg-amber-50/80 p-5 text-xs dark:bg-amber-950/25">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-semibold text-amber-800 uppercase dark:text-amber-300">
                Payment Incomplete · Order {failedGatewayOrder.orderNumber} (
                {formatINR(failedGatewayOrder.grandTotal)})
              </p>
              <p className="mt-1 text-ink">{failedGatewayOrder.message}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/cart"
                className="rounded-full border border-hairline bg-surface px-4 py-2 font-medium text-ink hover:border-ink"
              >
                Return to Cart
              </Link>
              <button
                type="button"
                disabled={retryingGateway}
                onClick={() => void handleRetryRazorpay()}
                className="rounded-full bg-ink px-5 py-2 font-medium text-canvas hover:opacity-90 disabled:opacity-50"
              >
                {retryingGateway ? 'Preparing…' : 'Retry Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {hasCartItems && (
      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-7">
          {/* Saved Addresses Quick Picker */}
          {user && user.addresses.length > 0 && (
            <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
              <p className="font-mono text-[11px] tracking-[0.16em] text-muted uppercase">
                Saved Delivery Addresses
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {user.addresses.map((a, idx) => (
                  <button
                    key={a.id ?? idx}
                    type="button"
                    onClick={() => selectSavedAddress(idx)}
                    className={`rounded-xl border p-3.5 text-left text-xs transition ${
                      pincode === a.pincode && line1 === a.line1
                        ? 'border-ink bg-stone-soft'
                        : 'border-hairline hover:border-ink/50'
                    }`}
                  >
                    <p className="font-semibold text-ink">{a.label || 'Saved Address'}</p>
                    <p className="mt-1 text-muted">
                      {a.line1}, {a.city}, {a.state} — {a.pincode}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Contact & B2B GSTIN */}
          <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
            <h2 className="font-display text-2xl text-ink">1. Contact & GST Invoice Details</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink">Email Address *</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.in"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-phone" className="block text-xs font-medium text-ink">Indian Mobile (+91) *</label>
                <input
                  id="checkout-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                {showGstinField || buyerGstin ? (
                  <>
                    <label htmlFor="checkout-gstin" className="block text-xs font-medium text-ink">
                      Business GSTIN (Optional — for B2B Input Tax Credit)
                    </label>
                    <input
                      id="checkout-gstin"
                      type="text"
                      maxLength={15}
                      value={buyerGstin}
                      onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                      placeholder="29ABCDE1234F1Z5"
                      className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-base text-ink uppercase focus:border-ink focus:outline-none sm:text-sm"
                    />
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowGstinField(true)}
                    className="text-xs font-medium text-bronze hover:underline"
                  >
                    + Add Business GSTIN (Claim 18% GST Input Credit)
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Shipping Address (Pincode-First for Instant Autofill) */}
          <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
            <h2 className="font-display text-2xl text-ink">2. Indian Delivery Address</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="checkout-full-name" className="block text-xs font-medium text-ink">Recipient Full Name *</label>
                <input
                  id="checkout-full-name"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-pincode" className="block text-xs font-medium text-ink">
                  6-Digit Pincode * (Auto-fills City &amp; State)
                </label>
                <input
                  id="checkout-pincode"
                  required
                  inputMode="numeric"
                  autoComplete="postal-code"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                  placeholder="560038"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 font-mono text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                />
                {pincodeMetaMsg && (
                  <p className="mt-1 text-[11px] font-medium text-sage">{pincodeMetaMsg}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="checkout-address-line1" className="block text-xs font-medium text-ink">
                  Flat, House No., Building, Street *
                </label>
                <input
                  id="checkout-address-line1"
                  required
                  autoComplete="address-line1"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-city" className="block text-xs font-medium text-ink">City *</label>
                <input
                  id="checkout-city"
                  required
                  autoComplete="address-level2"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="checkout-state" className="block text-xs font-medium text-ink">State / UT *</label>
                <select
                  id="checkout-state"
                  required
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                {showAddressExtras || line2 || landmark ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="checkout-address-line2" className="block text-xs font-medium text-ink">Area / Locality</label>
                      <input
                        id="checkout-address-line2"
                        autoComplete="address-line2"
                        value={line2}
                        onChange={(e) => setLine2(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="checkout-landmark" className="block text-xs font-medium text-ink">Landmark (Optional)</label>
                      <input
                        id="checkout-landmark"
                        value={landmark}
                        onChange={(e) => setLandmark(e.target.value)}
                        placeholder="Near metro / park"
                        className="mt-1.5 w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAddressExtras(true)}
                    className="text-xs font-medium text-bronze hover:underline"
                  >
                    + Add Area / Locality or Landmark (Optional)
                  </button>
                )}
              </div>
              <div className="sm:col-span-2 border-t border-hairline pt-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={billingSameAsShipping}
                    onChange={(e) => setBillingSameAsShipping(e.target.checked)}
                  />
                  Billing address for GST invoice is the same as delivery address
                </label>
                {!billingSameAsShipping && (
                  <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-hairline bg-canvas p-4 sm:grid-cols-2">
                    <input
                      required
                      value={billFullName}
                      onChange={(e) => setBillFullName(e.target.value)}
                      placeholder="Billing Entity / Full Name *"
                      className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink"
                    />
                    <input
                      required
                      value={billPhone}
                      onChange={(e) => setBillPhone(e.target.value)}
                      placeholder="Billing Phone (+91) *"
                      className="rounded-lg border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
                    />
                    <input
                      required
                      value={billLine1}
                      onChange={(e) => setBillLine1(e.target.value)}
                      placeholder="Billing Street / Office Address *"
                      className="sm:col-span-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink"
                    />
                    <input
                      value={billLine2}
                      onChange={(e) => setBillLine2(e.target.value)}
                      placeholder="Suite / Area (Optional)"
                      className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink"
                    />
                    <input
                      required
                      value={billCity}
                      onChange={(e) => setBillCity(e.target.value)}
                      placeholder="Billing City *"
                      className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink"
                    />
                    <select
                      aria-label="Billing State or Union Territory"
                      value={billState}
                      onChange={(e) => setBillState(e.target.value)}
                      className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      maxLength={6}
                      value={billPincode}
                      onChange={(e) => setBillPincode(e.target.value.replace(/\D/g, ''))}
                      placeholder="Billing Pincode *"
                      className="rounded-lg border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Shipping Method */}
          <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
            <h2 className="font-display text-2xl text-ink">3. Dispatch & Courier</h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setShippingMethod('standard')}
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition ${
                  shippingMethod === 'standard'
                    ? 'border-ink bg-stone-soft'
                    : 'border-hairline hover:border-ink/40'
                }`}
              >
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Truck className="h-3.5 w-3.5 shrink-0 text-bronze" />
                    Standard Insured (Delhivery)
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {shippingConfig
                      ? `${shippingConfig.standardEtaDays} · Free ≥ ${formatINR(shippingConfig.freeShippingThreshold)}`
                      : 'Calculating delivery window…'}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-ink">
                  {quote && quote.freeShippingRemaining <= 0
                    ? 'FREE'
                    : shippingConfig
                      ? formatINR(shippingConfig.standardShippingFee)
                      : '—'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShippingMethod('express')}
                className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition ${
                  shippingMethod === 'express'
                    ? 'border-ink bg-stone-soft'
                    : 'border-hairline hover:border-ink/40'
                }`}
              >
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Truck className="h-3.5 w-3.5 shrink-0 text-bronze" />
                    Express Air (BlueDart)
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {shippingConfig ? `${shippingConfig.expressEtaDays} priority air` : 'Priority air dispatch'}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-ink">
                  {shippingConfig ? formatINR(shippingConfig.expressShippingFee) : '—'}
                </span>
              </button>
            </div>
          </div>

          {/* Payment Method */}
          <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-ink">4. Payment Method</h2>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-sage uppercase">
                <Lock className="h-3 w-3" /> Tokenized · Zero Card Storage
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  id: 'upi' as const,
                  label: 'UPI / QR Instant (Recommended)',
                  sub: 'GPay, PhonePe, Paytm · Skip COD fee & priority dispatch',
                  icon: Smartphone,
                },
                { id: 'card' as const, label: 'Credit / Debit Card', sub: 'Visa, Mastercard, RuPay · EMI Ready', icon: CreditCard },
                { id: 'netbanking' as const, label: 'Netbanking', sub: 'HDFC, ICICI, SBI, Axis & more', icon: Landmark },
                {
                  id: 'cod' as const,
                  label: 'Cash on Delivery (COD)',
                  sub: codEligible
                    ? `+${formatINR(quote?.codEligibility.codFee ?? shippingConfig?.codFee ?? 0)} handling fee · OTP verify available`
                    : quote?.codEligibility.reason || 'Unavailable for this bag',
                  icon: Banknote,
                },
              ].map((m) => {
                const disabled = m.id === 'cod' && !codEligible
                const Icon = m.icon
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPaymentMethod(m.id)}
                    className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                      paymentMethod === m.id
                        ? 'border-ink bg-stone-soft'
                        : 'border-hairline hover:border-ink/40'
                    } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
                    <div>
                      <p className="text-xs font-semibold text-ink">{m.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{m.sub}</p>
                    </div>
                  </button>
                )
              })}
            </div>

            {paymentMethod === 'cod' && (
              <div className="mt-4 rounded-xl border border-amber-400/50 bg-amber-50/70 p-4 text-xs dark:bg-amber-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">
                      Optional: Verify COD Mobile via 6-Digit OTP for Faster Dispatch
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Or switch to UPI Instant above to save{' '}
                      {formatINR(quote?.codEligibility.codFee ?? shippingConfig?.codFee ?? 0)}.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sendingCodOtp || !phone.trim()}
                    onClick={async () => {
                      setSendingCodOtp(true)
                      try {
                        const r = await fetch('/api/checkout/cod-otp', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ phone, email: email || undefined }),
                        })
                        const j = await r.json()
                        if (!r.ok || !j.success) {
                          toast.error(j?.error?.message || 'Could not send COD OTP.')
                          return
                        }
                        setCodOtpToken(j.data.token)
                        toast.success(
                          j.data.devPreviewCode
                            ? `COD OTP sent (Test Preview: ${j.data.devPreviewCode})`
                            : j.data.message,
                        )
                      } finally {
                        setSendingCodOtp(false)
                      }
                    }}
                    className="rounded-lg bg-ink px-3.5 py-2 text-[11px] font-medium text-canvas hover:opacity-90 disabled:opacity-45"
                  >
                    {sendingCodOtp ? 'Sending…' : codOtpToken ? 'Resend OTP' : 'Send COD OTP'}
                  </button>
                </div>
                {codOtpToken && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      maxLength={6}
                      inputMode="numeric"
                      value={codOtpCode}
                      onChange={(e) => setCodOtpCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter 6-digit OTP"
                      className="h-10 w-full rounded-lg border border-hairline bg-surface px-3 font-mono text-base text-ink sm:h-9 sm:w-40 sm:text-xs"
                    />
                    <span className="text-[11px] text-sage">
                      {codOtpCode.length === 6 ? 'Ready to verify on submit' : 'Awaiting 6 digits'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Order Summary & GST Breakdown */}
        <aside className="lg:col-span-5">
          <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-6 lg:sticky lg:top-24">
            <h2 className="font-display text-2xl text-ink">Order & GST Summary</h2>

            <ul className="mt-4 divide-y divide-hairline">
              {(cart?.items ?? []).map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-stone-soft">
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">{item.productTitle}</p>
                    <p className="text-[11px] text-muted">
                      {item.variantTitle} × {item.quantity}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-medium text-ink">
                    {formatINR(item.unitPrice * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            {/* Inline Coupon */}
            <div className="mt-4 border-y border-hairline py-4">
              {quote?.couponCode ? (
                <div className="flex items-center justify-between text-xs text-sage">
                  <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
                    <Tag className="h-3.5 w-3.5" />
                    {quote.couponCode} applied
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeCoupon()}
                    className="underline hover:opacity-75"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Enter promo code"
                      aria-label="Promo code"
                      className="h-10 min-w-0 flex-1 rounded-lg border border-hairline bg-canvas px-3 font-mono text-base uppercase sm:h-9 sm:text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!couponInput.trim()) return
                        const ok = await applyCoupon(couponInput.trim())
                        if (ok) setCouponInput('')
                      }}
                      className="shrink-0 rounded-lg border border-ink px-3.5 text-xs font-medium text-ink hover:bg-ink hover:text-canvas"
                    >
                      Apply
                    </button>
                  </div>
                  {publicOffers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {publicOffers.map((offer) => (
                        <button
                          key={offer.code}
                          type="button"
                          onClick={() => void applyCoupon(offer.code)}
                          className="rounded-md border border-hairline bg-canvas px-2 py-1 font-mono text-[10px] text-ink hover:border-ink"
                          title={offer.description}
                        >
                          {offer.code} · {offer.type === 'percentage' ? `${offer.value}% off` : `${formatINR(offer.value)} off`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Store Credit & Gift Card */}
              <div className="mt-3 space-y-2.5 border-t border-hairline pt-3 text-xs">
                {availableStoreCredit > 0 && (
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={applyStoreCredit}
                        onChange={(e) => setApplyStoreCredit(e.target.checked)}
                      />
                      Apply Store Credit ({formatINR(availableStoreCredit)})
                    </span>
                    <span className="font-mono text-sage">Instant</span>
                  </label>
                )}

                {appliedGiftCard ? (
                  <div className="flex items-center justify-between text-xs text-sage">
                    <span className="font-mono">
                      Gift Card {appliedGiftCard.code} (up to {formatINR(appliedGiftCard.balance)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAppliedGiftCard(null)}
                      className="underline"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={giftCardInput}
                      onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
                      placeholder="Gift card code (optional)"
                      aria-label="Gift card code"
                      className="h-10 min-w-0 flex-1 rounded-lg border border-hairline bg-canvas px-3 font-mono text-base uppercase sm:h-9 sm:text-xs"
                    />
                    <button
                      type="button"
                      disabled={checkingGiftCard}
                      onClick={async () => {
                        if (!giftCardInput.trim()) return
                        setCheckingGiftCard(true)
                        try {
                          const r = await fetch('/api/gift-cards/check', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ code: giftCardInput.trim() }),
                          })
                          const j = await r.json()
                          if (!r.ok || !j.success) {
                            toast.error(j?.error?.message || 'Invalid gift card.')
                            return
                          }
                          setAppliedGiftCard({
                            code: j.data.code,
                            balance: Number(j.data.currentBalance ?? 0),
                          })
                          setGiftCardInput('')
                          toast.success(`Gift card ${j.data.code} applied (${formatINR(j.data.currentBalance)})`)
                        } finally {
                          setCheckingGiftCard(false)
                        }
                      }}
                      className="shrink-0 rounded-lg border border-hairline bg-canvas px-3 text-xs font-medium text-ink hover:border-ink"
                    >
                      {checkingGiftCard ? '…' : 'Redeem'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {quote && (
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between text-muted">
                  <span>Subtotal (incl. GST)</span>
                  <span className="font-mono text-ink">{formatINR(quote.subtotal)}</span>
                </div>
                {quote.discountTotal > 0 && (
                  <div className="flex justify-between text-sage">
                    <span>Discount ({quote.couponCode})</span>
                    <span className="font-mono">-{formatINR(quote.discountTotal)}</span>
                  </div>
                )}
                <div className="rounded-xl bg-stone-soft/70 p-3 text-[11px]">
                  <p className="font-mono font-medium text-ink uppercase">
                    GST Breakdown ({quote.gstType === 'intra_state' ? 'Intra-State · Karnataka' : `Inter-State · ${state}`})
                  </p>
                  <div className="mt-1.5 space-y-1 text-muted">
                    <div className="flex justify-between">
                      <span>Taxable Base Value</span>
                      <span className="font-mono">{formatINR(quote.taxableAmount, true)}</span>
                    </div>
                    {quote.gstType === 'intra_state' ? (
                      <>
                        <div className="flex justify-between">
                          <span>CGST</span>
                          <span className="font-mono">{formatINR(quote.cgstTotal, true)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SGST</span>
                          <span className="font-mono">{formatINR(quote.sgstTotal, true)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span>IGST</span>
                        <span className="font-mono">{formatINR(quote.igstTotal, true)}</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Shipping ({shippingMethod === 'express' ? 'Express Air' : 'Standard'})</span>
                  <span className="font-mono text-ink">
                    {quote.shippingTotal === 0 ? 'FREE' : formatINR(quote.shippingTotal)}
                  </span>
                </div>
                {quote.codFee > 0 && (
                  <div className="flex justify-between text-muted">
                    <span>COD Handling Fee</span>
                    <span className="font-mono text-ink">{formatINR(quote.codFee)}</span>
                  </div>
                )}
                {checkoutTotals.giftCardApplied > 0 && appliedGiftCard && (
                  <div className="flex justify-between text-sage">
                    <span>Gift Card ({appliedGiftCard.code})</span>
                    <span className="font-mono">-{formatINR(checkoutTotals.giftCardApplied)}</span>
                  </div>
                )}
                {checkoutTotals.storeCreditApplied > 0 && (
                  <div className="flex justify-between text-sage">
                    <span>Store Credit Applied</span>
                    <span className="font-mono">-{formatINR(checkoutTotals.storeCreditApplied)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-hairline pt-3 text-base font-semibold text-ink">
                  <span>Total Payable</span>
                  <span className="font-mono">{formatINR(checkoutTotals.netPayable)}</span>
                </div>
              </div>
            )}

            {quote && checkoutTotals.totalSavings > 0 && (
              <div className="mt-5 rounded-xl bg-sage/10 px-3.5 py-2.5 text-center text-xs font-medium text-sage">
                You’re saving{' '}
                <strong className="font-mono">{formatINR(checkoutTotals.totalSavings)}</strong>{' '}
                on this order
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3.5 text-sm font-medium text-canvas transition hover:opacity-90 disabled:opacity-75"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating your order…
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  {paymentMethod === 'cod'
                    ? `Confirm COD Order · ${formatINR(checkoutTotals.netPayable)}`
                    : checkoutTotals.netPayable === 0
                      ? `Complete Order · ${formatINR(0)}`
                      : `Pay ${formatINR(checkoutTotals.netPayable)} Securely`}
                </>
              )}
            </button>
            <p className="mt-3 text-center text-[11px] text-muted">
              Encrypted Checkout · 14-Day Returns · Instant GST Tax Invoice
            </p>
          </div>
        </aside>
      </form>
      )}

      {/* Interactive Test Payment Gateway Modal (UPI / Card / Netbanking) */}
      {pendingOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="NexaPay Interactive Test Gateway"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-3xl sm:p-7">
            <div className="flex items-center justify-between border-b border-hairline pb-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-bronze uppercase">
                  NexaPay Test Adapter · Tokenized
                </p>
                <h3 className="mt-0.5 font-display text-2xl text-ink">Authorize Payment</h3>
              </div>
              <span className="font-mono text-lg font-semibold text-ink">
                {formatINR(pendingOrder.grandTotal)}
              </span>
            </div>

            <div className="mt-4 space-y-3 text-xs text-muted">
              <p>
                Order <strong className="font-mono text-ink">{pendingOrder.orderNumber}</strong> has
                reserved stock for 15 minutes. Intent:{' '}
                <span className="font-mono">{pendingOrder.providerPaymentIntentId}</span>
              </p>

              {pendingOrder.paymentMethod === 'upi' && (
                <div className="rounded-xl border border-hairline bg-canvas p-3.5">
                  <label className="block font-medium text-ink">UPI Virtual Payment Address</label>
                  <input
                    value={upiVpa}
                    onChange={(e) => setUpiVpa(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-hairline bg-surface px-3 py-2 font-mono text-xs text-ink"
                  />
                </div>
              )}

              {pendingOrder.paymentMethod === 'card' && (
                <div className="rounded-xl border border-hairline bg-canvas p-3.5 font-mono text-[11px]">
                  Hosted Tokenized Field · Test Card **** 4242 · Exp 12/29
                </div>
              )}

              {pendingOrder.paymentMethod === 'netbanking' && (
                <div className="rounded-xl border border-hairline bg-canvas p-3.5 text-xs text-ink">
                  HDFC Bank / ICICI / SBI Retail Netbanking Test Authorization
                </div>
              )}
            </div>

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={confirmingPayment}
                onClick={() => void handleConfirmTestPayment('succeed')}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-sage py-3 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-75"
              >
                {confirmingPayment ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Confirming payment…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Simulate Successful Payment
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={confirmingPayment}
                onClick={() => void handleConfirmTestPayment('fail')}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-red-300 bg-red-50 py-2.5 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                Simulate Bank Decline (Releases Stock + Allows Retry)
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="text-sm text-muted">Preparing secure checkout…</p>
        </section>
      }
    >
      <CheckoutContent />
    </Suspense>
  )
}
