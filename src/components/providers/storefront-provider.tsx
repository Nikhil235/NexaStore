'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { trackEcommerceEvent } from '@/lib/commerce/analytics-client'
import type { HydratedCart } from '@/lib/commerce/cart'
import type { AppRole } from '@/access/roles'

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
  cartDrawerOpen: boolean
  setCartDrawerOpen: (open: boolean) => void
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
  theme: 'light' | 'dark'
  toggleTheme: () => void
  refreshAuth: () => Promise<PublicUser | null>
  refreshCart: () => Promise<HydratedCart | null>
  addToCart: (variantId: string, quantity?: number, openDrawer?: boolean) => Promise<boolean>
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
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('nx-theme') : null
    const initial = stored === 'dark' ? 'dark' : 'light'
    setTheme(initial)
    document.documentElement.classList.toggle('dark', initial === 'dark')
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light'
      document.documentElement.classList.toggle('dark', next === 'dark')
      window.localStorage.setItem('nx-theme', next)
      return next
    })
  }, [])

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
      setCart(nextCart)
      return nextCart
    } catch {
      return null
    } finally {
      setCartLoading(false)
    }
  }, [])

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
    async (variantId: string, quantity = 1, openDrawer = true) => {
      try {
        const res = await fetch('/api/cart/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ variantId, quantity }),
        })
        const json = await res.json()
        if (!res.ok || !json.success) {
          toast.error(json?.error?.message || 'Unable to add item to bag.')
          return false
        }
        setCart(json.data.cart)
        trackEcommerceEvent('add_to_cart', {
          currency: 'INR',
          value: Number(json.data.cart?.quote?.grandTotal ?? 0),
          items: [{ id: variantId, name: variantId, quantity }],
        })
        toast.success('Added to your bag')
        if (openDrawer) setCartDrawerOpen(true)
        return true
      } catch {
        toast.error('Network error while adding to bag.')
        return false
      }
    },
    [],
  )

  const updateCartItem = useCallback(
    async (itemId: string, quantity: number, newVariantId?: string) => {
      try {
        const res = await fetch(`/api/cart/items/${encodeURIComponent(itemId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity, ...(newVariantId ? { newVariantId } : {}) }),
        })
        const json = await res.json()
        if (!res.ok || !json.success) {
          toast.error(json?.error?.message || 'Unable to update quantity.')
          return false
        }
        setCart(json.data.cart)
        return true
      } catch {
        toast.error('Could not update bag item.')
        return false
      }
    },
    [],
  )

  const removeCartItem = useCallback(async (itemId: string) => {
    try {
      const res = await fetch(`/api/cart/items/${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json?.error?.message || 'Could not remove item.')
        return false
      }
      setCart(json.data.cart)
      toast.success('Removed from bag')
      return true
    } catch {
      return false
    }
  }, [])

  const applyCoupon = useCallback(async (code: string) => {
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
      setCart(json.data.cart)
      toast.success(`Coupon ${code.toUpperCase()} applied`)
      return true
    } catch {
      toast.error('Could not validate coupon.')
      return false
    }
  }, [])

  const removeCoupon = useCallback(async () => {
    try {
      const res = await fetch('/api/cart/coupon', { method: 'DELETE' })
      const json = await res.json()
      if (res.ok && json.success) {
        setCart(json.data.cart)
        toast.success('Coupon removed')
        return true
      }
      return false
    } catch {
      return false
    }
  }, [])

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!user) {
        toast.info('Please sign in to save items to your wishlist.')
        return false
      }
      try {
        const res = await fetch('/api/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId }),
        })
        const json = await res.json()
        if (!res.ok || !json.success) {
          toast.error(json?.error?.message || 'Could not update wishlist.')
          return false
        }
        setUser((prev) => (prev ? { ...prev, wishlistIds: json.data.wishlistIds } : prev))
        toast.success(json.data.added ? 'Saved to wishlist' : 'Removed from wishlist')
        return true
      } catch {
        return false
      }
    },
    [user],
  )

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    setUser(null)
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
        cartDrawerOpen,
        setCartDrawerOpen,
        searchOpen,
        setSearchOpen,
        theme,
        toggleTheme,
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
