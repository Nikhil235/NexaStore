'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Boxes,
  ClipboardList,
  ExternalLink,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquareText,
  Moon,
  Package,
  Settings,
  Sun,
  TicketPercent,
  Users,
  X,
} from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'
import { hasPermission } from '@/lib/commerce/rbac'
import type { SerializedStaffUser } from '@/lib/dashboard-auth'
import {
  DASHBOARD_NAV_ITEMS,
  type DashboardNavIconKey,
  type DashboardNavItem,
} from './nav-config'

const ICONS: Record<DashboardNavIconKey, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  orders: ClipboardList,
  products: Package,
  inventory: Boxes,
  customers: Users,
  coupons: TicketPercent,
  reviews: MessageSquareText,
  inquiries: Mail,
  content: FileText,
  settings: Settings,
  audit: History,
}

const GROUP_ORDER: Array<DashboardNavItem['group']> = [
  'Operations',
  'Catalog',
  'Growth & Care',
  'System',
]

export function DashboardShell({
  storeName,
  staff,
  children,
}: {
  storeName: string
  staff: SerializedStaffUser
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { theme, toggleTheme, logout } = useStorefront()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const allowedItems = DASHBOARD_NAV_ITEMS.filter((item) =>
    hasPermission(staff.role, item.permission),
  )

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      router.push('/login')
      router.refresh()
    } finally {
      setLoggingOut(false)
    }
  }

  const renderNavContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-hairline px-5">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2.5"
        >
          <span className="font-display text-2xl tracking-tight text-ink">
            {storeName}
          </span>
          <span className="rounded-full border border-bronze/30 bg-bronze/10 px-2 py-0.5 font-mono text-[10px] tracking-widest text-bronze uppercase">
            Ops
          </span>
        </Link>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            className="rounded-lg p-1.5 text-muted hover:bg-stone-soft hover:text-ink lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Operations navigation">
        {GROUP_ORDER.map((group) => {
          const items = allowedItems.filter((item) => item.group === group)
          if (items.length === 0) return null
          return (
            <div key={group}>
              <p className="px-3 font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
                {group}
              </p>
              <ul className="mt-2 space-y-1">
                {items.map((item) => {
                  const Icon = ICONS[item.icon]
                  const active =
                    item.href === '/dashboard'
                      ? pathname === '/dashboard'
                      : pathname === item.href || pathname?.startsWith(`${item.href}/`)

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                          active
                            ? 'bg-ink text-canvas'
                            : 'text-muted hover:bg-stone-soft hover:text-ink'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </nav>

      <div className="border-t border-hairline p-4">
        <div className="rounded-xl border border-hairline bg-canvas p-3">
          <p className="truncate text-xs font-semibold text-ink">{staff.name}</p>
          <p className="truncate font-mono text-[11px] text-muted">{staff.email}</p>
          <span className="mt-2 inline-flex rounded-full border border-bronze/30 bg-bronze/10 px-2 py-0.5 font-mono text-[10px] tracking-wider text-bronze uppercase">
            {staff.roleLabel}
          </span>
        </div>
        <Link
          href="/"
          className="mt-2.5 flex items-center justify-between rounded-xl border border-hairline px-3 py-2 text-xs font-medium text-muted transition hover:bg-stone-soft hover:text-ink"
        >
          <span>View Storefront</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-hairline bg-surface lg:block">
        <div className="sticky top-0 h-screen">{renderNavContent()}</div>
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-dvh w-[min(18rem,85vw)] border-r border-hairline bg-surface shadow-2xl">
            {renderNavContent(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-hairline bg-canvas/90 px-4 backdrop-blur-md sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-ink hover:bg-stone-soft lg:hidden"
              aria-label="Open operations menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <span className="font-display text-xl text-ink">{storeName}</span>
              <span className="rounded-full border border-bronze/30 bg-bronze/10 px-2 py-0.5 font-mono text-[10px] text-bronze uppercase">
                Ops
              </span>
            </div>
            <span className="hidden font-mono text-xs text-muted lg:inline">
              Store Operations Console · INR / GST
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface text-ink hover:bg-stone-soft"
              aria-label="Toggle color theme"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2 rounded-full border border-hairline bg-surface py-1 pr-3 pl-1.5 sm:flex">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink font-mono text-[11px] font-semibold text-canvas">
                {staff.name.charAt(0).toUpperCase()}
              </span>
              <div className="leading-tight">
                <p className="text-xs font-medium text-ink">{staff.name}</p>
              </div>
              <span className="rounded-full bg-stone-soft px-2 py-0.5 font-mono text-[10px] text-muted uppercase">
                {staff.roleLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 text-xs font-medium text-ink transition hover:bg-stone-soft disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{loggingOut ? 'Signing out...' : 'Logout'}</span>
            </button>
          </div>
        </header>

        <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </div>
    </div>
  )
}
