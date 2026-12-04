'use client'

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { trackEcommerceEvent } from '@/lib/commerce/analytics-client'
import type { HydratedCart, HydratedCartItem } from '@/lib/commerce/cart'
import { DEFAULT_STORE_PRICING_CONFIG, roundMoney } from '@/lib/commerce/pricing'
import type { AppRole } from '@/access/roles'

export interface OptimisticCartItemInput {
  productId: string
  productSlug: string
  productTitle: string
  variantId: string
  variantTitle: string
  sku?: string
  optionColor?: string
  optionEdition?: string
  unitPrice: number
  compareAtPrice?: number | null
  availableStock?: number
  imageUrl?: string | null
  imageAlt?: string
}

const CART_CACHE_STORAGE_KEY = 'nx-cart-cache'

function buildOptimisticCart(
  prevCart: HydratedCart | null,
  nextItems: HydratedCartItem[],
): HydratedCart {
  const prevQuote = prevCart?.quote
  const standardShippingFee =
    prevQuote?.standardShippingFee ?? DEFAULT_STORE_PRICING_CONFIG.standardShippingFee
  const inferredThreshold =
    prevQuote && prevQuote.freeShippingRemaining > 0
      ? roundMoney(
          Math.max(0, prevQuote.subtotal - prevQuote.discountTotal) +
            prevQuote.freeShippingRemaining,
        )
      : DEFAULT_STORE_PRICING_CONFIG.freeShippingThreshold

  const subtotal = roundMoney(
    nextItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  )
  const discountTotal =
    nextItems.length === 0 ? 0 : Math.min(subtotal, prevQuote?.discountTotal ?? 0)
  const netAfterDiscount = Math.max(0, roundMoney(subtotal - discountTotal))
  const freeShippingRemaining =
    nextItems.length === 0
      ? inferredThreshold
      : Math.max(0, roundMoney(inferredThreshold - netAfterDiscount))
  const shippingTotal =
    nextItems.length === 0 || freeShippingRemaining === 0 ? 0 : standardShippingFee
  const grandTotal = nextItems.length === 0 ? 0 : roundMoney(netAfterDiscount + shippingTotal)
  const totalWeightGrams = nextItems.reduce(
    (sum, item) => sum + (item.weightGrams || 350) * item.quantity,
    0,
  )

  return {
    id: prevCart?.id ?? '',
    sessionId: prevCart?.sessionId ?? '',
    couponCode: nextItems.length === 0 ? null : (prevCart?.couponCode ?? null),
    itemCount: nextItems.reduce((sum, item) => sum + item.quantity, 0),
    items: nextItems,
    quote: {
      currency: 'INR',
      gstType: prevQuote?.gstType ?? 'inter_state',
      subtotal,
      discountTotal,
      couponCode: nextItems.length === 0 ? null : (prevQuote?.couponCode ?? null),
      taxableAmount: prevQuote?.taxableAmount ?? netAfterDiscount,
      cgstTotal: prevQuote?.cgstTotal ?? 0,
      sgstTotal: prevQuote?.sgstTotal ?? 0,
      igstTotal: prevQuote?.igstTotal ?? 0,
      taxTotal: prevQuote?.taxTotal ?? 0,
      shippingTotal,
      standardShippingFee,
      freeShippingRemaining,
      codEligibility: prevQuote?.codEligibility ?? {
        eligible: true,
        codFee: DEFAULT_STORE_PRICING_CONFIG.codFee,
      },
      codFee: prevQuote?.codFee ?? 0,
      grandTotal,
      totalWeightGrams,
      items: prevQuote?.items ?? [],
    },
  }
}

function writeCartSessionCache(nextCart: HydratedCart | null) {
  if (typeof window === 'undefined') return
  try {
    if (!nextCart) {
      window.sessionStorage.removeItem(CART_CACHE_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(CART_CACHE_STORAGE_KEY, JSON.stringify(nextCart))
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export interface PublicUser {
  id: string
  email: string
  name: string
  phone: string
  role: AppRole
  status: 'active' | 'blocked'
  emailVerified: boolean
  gstin: string
  addresses: Array<{
    id?: string | null
    label?: string | null
    fullName: string
    phone: string
    line1: string
    line2?: string | null
    landmark?: string | null
    city: string
    state: string
    pincode: string
    country?: string | null
    isDefaultShipping?: boolean | null
    isDefaultBilling?: boolean | null
  }>
  wishlistIds: string[]
}

interface StorefrontContextValue {
  user: PublicUser | null
  authLoading: boolean
  cart: HydratedCart | null
  cartLoading: boolean
  cartSyncing: boolean
  cartDrawerOpen: boolean
  setCartDrawerOpen: (open: boolean) => void
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
  theme: 'light' | 'dark'
  toggleTheme: () => void
  setAuthenticatedUser: (nextUser: PublicUser | null) => void
  clearCartOptimistic: () => void
  refreshAuth: () => Promise<PublicUser | null>
  refreshCart: () => Promise<HydratedCart | null>
  addToCart: (
    variantId: string,
    quantity?: number,
    openDrawer?: boolean,
    optimisticItem?: OptimisticCartItemInput,
  ) => Promise<boolean>
  updateCartItem: (itemId: string, quantity: number, newVariantId?: string) => Promise<boolean>
  removeCartItem: (itemId: string) => Promise<boolean>
  applyCoupon: (code: string) => Promise<boolean>
  removeCoupon: () => Promise<boolean>
  toggleWishlist: (productId: string) => Promise<boolean>
  logout: () => Promise<void>
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null)

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [cart, setCart] = useState<HydratedCart | null>(null)
  const [cartLoading, setCartLoading] = useState(true)
  const [cartSyncing, setCartSyncing] = useState(false)
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  const cartRef = useRef<HydratedCart | null>(null)
  const lastConfirmedCartRef = useRef<HydratedCart | null>(null)
  const pendingMutationsRef = useRef(0)
  const mutationQueueRef = useRef<Promise<unknown>>(Promise.resolve())

  const applyCartState = useCallback((nextCart: HydratedCart | null) => {
    cartRef.current = nextCart
    setCart(nextCart)
  }, [])

  const enqueueCartMutation = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    pendingMutationsRef.current += 1
    setCartSyncing(true)

    const run = async (): Promise<T> => {
      try {
        return await task()
      } finally {
        pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1)
        if (pendingMutationsRef.current === 0) {
          setCartSyncing(false)
        }
      }
    }

    const nextPromise = mutationQueueRef.current.then(run, run)
    mutationQueueRef.current = nextPromise.catch(() => undefined)
    return nextPromise
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const stored = window.localStorage.getItem('nx-theme')
    const initial = stored === 'dark' ? 'dark' : 'light'
    setTheme(initial)
    document.documentElement.classList.toggle('dark', initial === 'dark')

    try {
      const cachedRaw = window.sessionStorage.getItem(CART_CACHE_STORAGE_KEY)
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as HydratedCart
        if (parsed && Array.isArray(parsed.items)) {
          cartRef.current = parsed
          lastConfirmedCartRef.current = parsed
          setCart(parsed)
          setCartLoading(false)
        }
      }
    } catch {
      // Ignore malformed cache
    }
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light'
      document.documentElement.classList.toggle('dark', next === 'dark')
      window.localStorage.setItem('nx-theme', next)
      return next
    })
  }, [])

  const setAuthenticatedUser = useCallback((nextUser: PublicUser | null) => {
    setUser(nextUser)
    setAuthLoading(false)
  }, [])

  const clearCartOptimistic = useCallback(() => {
    const emptyCart = buildOptimisticCart(cartRef.current, [])
    lastConfirmedCartRef.current = emptyCart
    writeCartSessionCache(null)
    applyCartState(emptyCart)
  }, [applyCartState])

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' })
      const json = await res.json()
      const nextUser = (json?.data?.user as PublicUser | null) ?? null
      setUser(nextUser)
      return nextUser
    } catch {
      setUser(null)
      return null
    } finally {
      setAuthLoading(false)
    }
  }, [])

  const refreshCart = useCallback(async () => {
    try {
      const res = await fetch('/api/cart', { cache: 'no-store' })
      const json = await res.json()
      const nextCart = (json?.data?.cart as HydratedCart | null) ?? null
      lastConfirmedCartRef.current = nextCart
      writeCartSessionCache(nextCart)
      if (pendingMutationsRef.current === 0) {
        applyCartState(nextCart)
      }
      return nextCart
    } catch {
      return null
    } finally {
      setCartLoading(false)
    }
  }, [applyCartState])

  useEffect(() => {
    void refreshAuth()
    void refreshCart()
  }, [refreshAuth, refreshCart])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const addToCart = useCallback(
    async (
      variantId: string,
      quantity = 1,
      openDrawer = true,
      optimisticItem?: OptimisticCartItemInput,
    ) => {
      const current = cartRef.current
      if (current) {
        const existingIdx = current.items.findIndex((i) => i.variantId === variantId)
        if (existingIdx >= 0) {
          const nextItems = current.items.map((item, idx) =>
            idx === existingIdx
              ? {
                  ...item,
                  quantity: Math.min(
                    Math.max(item.availableStock || 20, item.quantity + quantity),
                    item.quantity + quantity,
                  ),
                }
              : item,
          )
          applyCartState(buildOptimisticCart(current, nextItems))
          setCartLoading(false)
        } else if (optimisticItem) {
          const newItem: HydratedCartItem = {
            id: optimisticItem.variantId,
            productId: optimisticItem.productId,
            productSlug: optimisticItem.productSlug,
            productTitle: optimisticItem.productTitle,
            variantId: optimisticItem.variantId,
            variantTitle: optimisticItem.variantTitle,
            sku: optimisticItem.sku ?? optimisticItem.variantId,
            optionColor: optimisticItem.optionColor ?? '',
            optionEdition: optimisticItem.optionEdition ?? 'Standard',
            unitPrice: optimisticItem.unitPrice,
            compareAtPrice: optimisticItem.compareAtPrice ?? null,
            quantity,
            availableStock: Math.max(quantity, optimisticItem.availableStock ?? 10),
            codEligible: true,
            hsnCode: '8518',
            gstRate: DEFAULT_STORE_PRICING_CONFIG.defaultGstRate,
            weightGrams: 350,
            categoryId: null,
            imageUrl: optimisticItem.imageUrl ?? null,
            imageAlt: optimisticItem.imageAlt ?? optimisticItem.productTitle,
            availableVariants: [],
          }
          applyCartState(buildOptimisticCart(current, [...current.items, newItem]))
          setCartLoading(false)
        }
      } else if (optimisticItem) {
        const newItem: HydratedCartItem = {
          id: optimisticItem.variantId,
          productId: optimisticItem.productId,
          productSlug: optimisticItem.productSlug,
          productTitle: optimisticItem.productTitle,
          variantId: optimisticItem.variantId,
          variantTitle: optimisticItem.variantTitle,
          sku: optimisticItem.sku ?? optimisticItem.variantId,
          optionColor: optimisticItem.optionColor ?? '',
          optionEdition: optimisticItem.optionEdition ?? 'Standard',
          unitPrice: optimisticItem.unitPrice,
          compareAtPrice: optimisticItem.compareAtPrice ?? null,
          quantity,
          availableStock: Math.max(quantity, optimisticItem.availableStock ?? 10),
          codEligible: true,
          hsnCode: '8518',
          gstRate: DEFAULT_STORE_PRICING_CONFIG.defaultGstRate,
          weightGrams: 350,
          categoryId: null,
          imageUrl: optimisticItem.imageUrl ?? null,
          imageAlt: optimisticItem.imageAlt ?? optimisticItem.productTitle,
          availableVariants: [],
        }
        applyCartState(buildOptimisticCart(null, [newItem]))
        setCartLoading(false)
      }

      if (openDrawer) setCartDrawerOpen(true)
      toast.success('Added to your bag')

      return enqueueCartMutation(async () => {
        try {
          const res = await fetch('/api/cart/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ variantId, quantity }),
          })
          const json = await res.json()
          if (!res.ok || !json.success) {
            if (pendingMutationsRef.current <= 1) {
              applyCartState(lastConfirmedCartRef.current)
            }
            toast.error(json?.error?.message || 'Unable to add item to bag.')
            return false
          }
          const serverCart = json.data.cart as HydratedCart
          lastConfirmedCartRef.current = serverCart
          writeCartSessionCache(serverCart)
          if (pendingMutationsRef.current <= 1) {
            applyCartState(serverCart)
          }
          trackEcommerceEvent('add_to_cart', {
            currency: 'INR',
            value: Number(serverCart?.quote?.grandTotal ?? 0),
            items: [{ id: variantId, name: variantId, quantity }],
          })
          return true
        } catch {
          if (pendingMutationsRef.current <= 1) {
            applyCartState(lastConfirmedCartRef.current)
          }
          toast.error('Network error while adding to bag.')
          return false
        }
      })
    },
    [applyCartState, enqueueCartMutation],
  )

  const updateCartItem = useCallback(
    async (itemId: string, quantity: number, newVariantId?: string) => {
      const current = cartRef.current
      if (current) {
        const nextItems =
          quantity <= 0
            ? current.items.filter((i) => i.id !== itemId && i.variantId !== itemId)
            : current.items.map((item) => {
                if (item.id !== itemId && item.variantId !== itemId) return item
                const switched = newVariantId
                  ? item.availableVariants.find((sv) => sv.id === newVariantId)
                  : undefined
                return {
                  ...item,
                  quantity,
                  ...(switched
                    ? {
                        variantId: switched.id,
                        variantTitle: switched.title,
                        sku: switched.sku,
                        unitPrice: switched.price,
                        availableStock: switched.availableStock,
                      }
                    : {}),
                }
              })
        applyCartState(buildOptimisticCart(current, nextItems))
      }

      return enqueueCartMutation(async () => {
        try {
          const res = await fetch(`/api/cart/items/${encodeURIComponent(itemId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quantity, ...(newVariantId ? { newVariantId } : {}) }),
          })
          const json = await res.json()
          if (!res.ok || !json.success) {
            if (pendingMutationsRef.current <= 1) {
              applyCartState(lastConfirmedCartRef.current)
            }
            toast.error(json?.error?.message || 'Unable to update quantity.')
            return false
          }
          const serverCart = json.data.cart as HydratedCart
          lastConfirmedCartRef.current = serverCart
          writeCartSessionCache(serverCart)
          if (pendingMutationsRef.current <= 1) {
            applyCartState(serverCart)
          }
          return true
        } catch {
          if (pendingMutationsRef.current <= 1) {
            applyCartState(lastConfirmedCartRef.current)
          }
          toast.error('Could not update bag item.')
          return false
        }
      })
    },
    [applyCartState, enqueueCartMutation],
  )

  const removeCartItem = useCallback(
    async (itemId: string) => {
      const current = cartRef.current
      if (current) {
        const nextItems = current.items.filter(
          (i) => i.id !== itemId && i.variantId !== itemId,
        )
        applyCartState(buildOptimisticCart(current, nextItems))
      }
      toast.success('Removed from bag')

      return enqueueCartMutation(async () => {
        try {
          const res = await fetch(`/api/cart/items/${encodeURIComponent(itemId)}`, {
            method: 'DELETE',
          })
          const json = await res.json()
          if (!res.ok || !json.success) {
            if (pendingMutationsRef.current <= 1) {
              applyCartState(lastConfirmedCartRef.current)
            }
            toast.error(json?.error?.message || 'Could not remove item.')
            return false
          }
          const serverCart = json.data.cart as HydratedCart
          lastConfirmedCartRef.current = serverCart
          writeCartSessionCache(serverCart)
          if (pendingMutationsRef.current <= 1) {
            applyCartState(serverCart)
          }
          return true
        } catch {
          if (pendingMutationsRef.current <= 1) {
            applyCartState(lastConfirmedCartRef.current)
          }
          toast.error('Network error while removing item.')
          return false
        }
      })
    },
    [applyCartState, enqueueCartMutation],
  )

  const applyCoupon = useCallback(
    async (code: string) => {
      return enqueueCartMutation(async () => {
        try {
          const res = await fetch('/api/cart/coupon', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
          })
          const json = await res.json()
          if (!res.ok || !json.success) {
            toast.error(json?.error?.message || 'Coupon could not be applied.')
            return false
          }
          const serverCart = json.data.cart as HydratedCart
          lastConfirmedCartRef.current = serverCart
          writeCartSessionCache(serverCart)
          applyCartState(serverCart)
          toast.success(`Coupon ${code.toUpperCase()} applied`)
          return true
        } catch {
          toast.error('Could not validate coupon.')
          return false
        }
      })
    },
    [applyCartState, enqueueCartMutation],
  )

  const removeCoupon = useCallback(async () => {
    return enqueueCartMutation(async () => {
      try {
        const res = await fetch('/api/cart/coupon', { method: 'DELETE' })
        const json = await res.json()
        if (res.ok && json.success) {
          const serverCart = json.data.cart as HydratedCart
          lastConfirmedCartRef.current = serverCart
          writeCartSessionCache(serverCart)
          applyCartState(serverCart)
          toast.success('Coupon removed')
          return true
        }
        return false
      } catch {
        return false
      }
    })
  }, [applyCartState, enqueueCartMutation])

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!user) {
        toast.info('Please sign in to save items to your wishlist.')
        return false
      }
      const prevWishlistIds = user.wishlistIds ?? []
      const wasSaved = prevWishlistIds.includes(productId)
      const optimisticWishlistIds = wasSaved
        ? prevWishlistIds.filter((id) => id !== productId)
        : [...prevWishlistIds, productId]

      setUser((prev) => (prev ? { ...prev, wishlistIds: optimisticWishlistIds } : prev))
      toast.success(wasSaved ? 'Removed from wishlist' : 'Saved to wishlist')

      try {
        const res = await fetch('/api/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId }),
        })
        const json = await res.json()
        if (!res.ok || !json.success) {
          setUser((prev) => (prev ? { ...prev, wishlistIds: prevWishlistIds } : prev))
          toast.error(json?.error?.message || 'Could not update wishlist.')
          return false
        }
        setUser((prev) => (prev ? { ...prev, wishlistIds: json.data.wishlistIds } : prev))
        return true
      } catch {
        setUser((prev) => (prev ? { ...prev, wishlistIds: prevWishlistIds } : prev))
        return false
      }
    },
    [user],
  )

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    setUser(null)
    writeCartSessionCache(null)
    await refreshCart()
    toast.success('Signed out cleanly')
  }, [refreshCart])

  return (
    <StorefrontContext.Provider
      value={{
        user,
        authLoading,
        cart,
        cartLoading,
        cartSyncing,
        cartDrawerOpen,
        setCartDrawerOpen,
        searchOpen,
        setSearchOpen,
        theme,
        toggleTheme,
        setAuthenticatedUser,
        clearCartOptimistic,
        refreshAuth,
        refreshCart,
        addToCart,
        updateCartItem,
        removeCartItem,
        applyCoupon,
        removeCoupon,
        toggleWishlist,
        logout,
      }}
    >
      {children}
    </StorefrontContext.Provider>
  )
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext)
  if (!ctx) throw new Error('useStorefront must be used within StorefrontProvider')
  return ctx
}
