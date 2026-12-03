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
    setMobileMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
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
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 items-baseline gap-2">
            <span className="font-display text-xl tracking-tight text-ink sm:text-[28px]">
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
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Bag
          </Link>
        </div>
      </header>
    )
  }

  return (
    <>
      {announcement && (
        <div className="no-print border-b border-hairline/70 bg-ink px-3 py-1.5 text-center text-[10px] leading-snug font-medium tracking-wide text-canvas sm:px-4 sm:py-2 sm:text-[11px]">
          {announcement}
        </div>
      )}
      <header className="no-print sticky top-0 z-40 border-b border-hairline bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-panel"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hairline text-ink hover:bg-stone-soft lg:hidden"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/" className="flex min-w-0 items-baseline gap-2">
              <span className="truncate font-display text-xl tracking-tight text-ink sm:text-[28px]">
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

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center gap-2 rounded-full border border-hairline bg-surface px-0 text-xs text-muted transition-colors duration-150 hover:border-ink/40 hover:text-ink md:w-auto md:px-3"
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
              className="hidden h-9 w-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-stone-soft hover:text-ink sm:inline-flex"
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
              className="relative hidden h-9 w-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-stone-soft hover:text-ink sm:inline-flex"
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
              className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-full text-xs font-medium text-muted transition-colors duration-150 hover:bg-stone-soft hover:text-ink sm:w-auto sm:px-2.5"
              aria-label={user ? 'My Account' : 'Sign In'}
            >
              <User className="h-4 w-4" />
              <span className="hidden xl:inline">{user ? user.name.split(' ')[0] : 'Sign In'}</span>
            </Link>

            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              className="relative inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3 text-xs font-medium text-canvas transition-opacity duration-150 hover:opacity-90 sm:px-3.5"
              aria-label="Open shopping bag"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">{itemCount}</span>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <>
            <div
              className="fixed inset-x-0 top-14 bottom-0 z-30 bg-ink/40 backdrop-blur-xs lg:hidden"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              id="mobile-nav-panel"
              className="relative z-40 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-hairline bg-canvas px-4 py-4 shadow-xl lg:hidden"
            >
              <div className="flex flex-col space-y-1">
                <Link
                  href="/products"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-stone-soft"
                >
                  All Objects
                </Link>
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/categories/${cat.slug}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-xl px-3 py-2.5 text-sm text-muted hover:bg-stone-soft hover:text-ink"
                  >
                    {cat.name}
                  </Link>
                ))}
                <div className="my-2 border-t border-hairline" />
                <Link
                  href="/orders/track"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-xl px-3 py-2.5 text-sm text-muted hover:bg-stone-soft hover:text-ink"
                >
                  Track Order
                </Link>
                <Link
                  href="/about"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-xl px-3 py-2.5 text-sm text-muted hover:bg-stone-soft hover:text-ink"
                >
                  About & Craft
                </Link>
                <Link
                  href="/contact"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-xl px-3 py-2.5 text-sm text-muted hover:bg-stone-soft hover:text-ink"
                >
                  Contact Concierge
                </Link>
                <Link
                  href="/faq"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-xl px-3 py-2.5 text-sm text-muted hover:bg-stone-soft hover:text-ink"
                >
                  FAQs & GST Help
                </Link>
                <div className="my-2 border-t border-hairline" />
                <Link
                  href={user ? '/account' : '/login'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-stone-soft"
                >
                  <User className="h-4 w-4 text-muted" />
                  <span>{user ? `My Account (${user.name.split(' ')[0]})` : 'Sign In / Register'}</span>
                </Link>
                <Link
                  href={user ? '/account/wishlist' : '/login?redirect=/account/wishlist'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center justify-between rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-stone-soft"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Heart className="h-4 w-4 text-muted" />
                    Saved Wishlist
                  </span>
                  {wishlistCount > 0 && (
                    <span className="rounded-full bg-bronze px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                      {wishlistCount}
                    </span>
                  )}
                </Link>
                {isStaff && (
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-bronze hover:bg-bronze/10"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    Operations Dashboard
                  </Link>
                )}
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm text-ink hover:bg-stone-soft"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {theme === 'dark' ? (
                      <Sun className="h-4 w-4 text-muted" />
                    ) : (
                      <Moon className="h-4 w-4 text-muted" />
                    )}
                    {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  </span>
                  <span className="font-mono text-[10px] text-muted uppercase">{theme}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </header>
    </>
  )
}
