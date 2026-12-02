'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Heart,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  Search,
  ShoppingBag,
  Sun,
  User,
  X,
} from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'

interface SiteHeaderProps {
  announcement: string
  storeName: string
  categories: Array<{ id: string; name: string; slug: string }>
}

export function SiteHeader({ announcement, storeName, categories }: SiteHeaderProps) {
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [shortcutLabel, setShortcutLabel] = useState('Ctrl K')
  const {
    user,
    cart,
    setCartDrawerOpen,
    setSearchOpen,
    theme,
    toggleTheme,
  } = useStorefront()

  useEffect(() => {
    if (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)) {
      setShortcutLabel('⌘K')
    }
  }, [])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileMenuOpen])

  const isStaff = Boolean(user && user.role !== 'customer')
  const itemCount = cart?.itemCount ?? 0
  const wishlistCount = user?.wishlistIds?.length ?? 0

  if (pathname?.startsWith('/dashboard')) {
    return null
  }

  if (pathname === '/checkout') {
    return (
      <header className="no-print sticky top-0 z-40 border-b border-hairline bg-canvas/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-display text-2xl tracking-tight text-ink sm:text-[28px]">
              {storeName}
            </span>
            <span className="hidden font-mono text-[10px] tracking-[0.2em] text-muted uppercase sm:inline">
              IN
            </span>
          </Link>
          <div className="hidden items-center gap-2 font-mono text-[11px] text-sage sm:inline-flex">
            <Lock className="h-3.5 w-3.5" />
            <span>100% Secure Razorpay Encrypted Checkout</span>
          </div>
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Bag
          </Link>
        </div>
      </header>
    )
  }

  return (
    <header className="no-print sticky top-0 z-40 border-b border-hairline bg-canvas/90 backdrop-blur-md">
      {announcement && (
        <div className="border-b border-hairline/70 bg-ink px-4 py-2 text-center text-[11px] font-medium tracking-wide text-canvas">
          {announcement}
        </div>
      )}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-panel"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink hover:bg-stone-soft sm:h-9 sm:w-9 lg:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-display text-2xl tracking-tight text-ink sm:text-[28px]">
              {storeName}
            </span>
            <span className="hidden font-mono text-[10px] tracking-[0.2em] text-muted uppercase sm:inline">
              IN
            </span>
          </Link>
        </div>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Primary">
          <Link
            href="/products"
            className={`text-sm transition-colors duration-150 ${
              pathname === '/products' ? 'font-medium text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            All Objects
          </Link>
          {categories.slice(0, 5).map((cat) => (
            <Link
              key={cat.id}
              href={`/categories/${cat.slug}`}
              className={`text-sm transition-colors duration-150 ${
                pathname === `/categories/${cat.slug}`
                  ? 'font-medium text-ink'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {cat.name.split(' & ')[0]}
            </Link>
          ))}
          <Link
            href="/orders/track"
            className={`text-sm transition-colors duration-150 ${
              pathname === '/orders/track' ? 'font-medium text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            Track Order
          </Link>
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-hairline bg-surface px-3 text-xs text-muted transition-colors duration-150 hover:border-ink/40 hover:text-ink sm:h-9"
            aria-label="Open instant search"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden rounded border border-hairline bg-stone-soft px-1.5 py-0.5 font-mono text-[10px] text-muted lg:inline">
              {shortcutLabel}
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-stone-soft hover:text-ink sm:h-9 sm:w-9"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {isStaff && (
            <Link
              href="/dashboard"
              className="hidden h-9 items-center gap-1.5 rounded-full border border-bronze/40 bg-bronze/10 px-3 text-xs font-medium text-bronze transition-colors duration-150 hover:bg-bronze/20 sm:inline-flex"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Ops
            </Link>
          )}

          <Link
            href={user ? '/account/wishlist' : '/login?redirect=/account/wishlist'}
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-stone-soft hover:text-ink sm:h-9 sm:w-9"
            aria-label="Wishlist"
          >
            <Heart className="h-4 w-4" />
            {wishlistCount > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bronze px-1 font-mono text-[9px] font-semibold tabular-nums text-white">
                {wishlistCount}
              </span>
            )}
          </Link>

          <Link
            href={user ? '/account' : '/login'}
            className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted transition-colors duration-150 hover:bg-stone-soft hover:text-ink sm:h-9"
            aria-label={user ? 'My Account' : 'Sign In'}
          >
            <User className="h-4 w-4" />
            <span className="hidden xl:inline">{user ? user.name.split(' ')[0] : 'Sign In'}</span>
          </Link>

          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="relative inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-3.5 text-xs font-medium text-canvas transition-opacity duration-150 hover:opacity-90 sm:h-9"
            aria-label="Open shopping bag"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums">{itemCount}</span>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div id="mobile-nav-panel" className="border-t border-hairline bg-canvas px-6 py-5 lg:hidden">
          <div className="flex flex-col space-y-3">
            <Link
              href="/products"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-medium text-ink"
            >
              All Objects
            </Link>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/categories/${cat.slug}`}
                onClick={() => setMobileMenuOpen(false)}
                className="text-sm text-muted hover:text-ink"
              >
                {cat.name}
              </Link>
            ))}
            <div className="my-2 border-t border-hairline" />
            <Link
              href="/orders/track"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm text-muted hover:text-ink"
            >
              Track Order
            </Link>
            <Link
              href="/about"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm text-muted hover:text-ink"
            >
              About & Craft
            </Link>
            {isStaff && (
              <Link
                href="/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="text-sm font-medium text-bronze"
              >
                Operations Dashboard
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
