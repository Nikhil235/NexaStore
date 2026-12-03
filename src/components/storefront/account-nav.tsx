'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Gift, Heart, LayoutDashboard, LogOut, MapPin, Package, ShieldCheck, User } from 'lucide-react'
import { useStorefront } from '@/components/providers/storefront-provider'

export function AccountNav({ role, name, email }: { role: string; name: string; email: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const { logout } = useStorefront()

  const links = [
    { href: '/account', label: 'Profile & GSTIN', icon: User },
    { href: '/account/orders', label: 'Orders & Invoices', icon: Package },
    { href: '/account/addresses', label: 'Saved Addresses', icon: MapPin },
    { href: '/account/wishlist', label: 'Wishlist', icon: Heart },
    { href: '/account/rewards', label: 'Store Credit & Gift Cards', icon: Gift },
    { href: '/account/privacy', label: 'Privacy & DPDP Data', icon: ShieldCheck },
  ]

  return (
    <aside className="no-print space-y-4 lg:space-y-5">
      <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5">
        <p className="font-mono text-[10px] tracking-[0.16em] text-bronze uppercase">
          {role.replace(/_/g, ' ')}
        </p>
        <p className="mt-1 font-display text-2xl text-ink">{name}</p>
        <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{email}</p>
      </div>

      <nav className="flex gap-1.5 overflow-x-auto rounded-2xl border border-hairline bg-surface p-2 lg:block lg:space-y-1 lg:overflow-visible lg:p-3">
        {links.map((l) => {
          const Icon = l.icon
          const active =
            l.href === '/account' ? pathname === '/account' : pathname?.startsWith(l.href)
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-xs font-medium transition lg:gap-2.5 lg:whitespace-normal ${
                active ? 'bg-ink text-canvas' : 'text-muted hover:bg-stone-soft hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {l.label}
            </Link>
          )
        })}
        {role !== 'customer' && (
          <Link
            href="/dashboard"
            className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-xs font-medium text-bronze hover:bg-bronze/10 lg:gap-2.5 lg:whitespace-normal"
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            Operations Dashboard
          </Link>
        )}
        <button
          type="button"
          onClick={async () => {
            await logout()
            router.push('/')
            router.refresh()
          }}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-xs font-medium text-red-600 hover:bg-red-50 lg:w-full lg:gap-2.5 lg:whitespace-normal dark:hover:bg-red-950/30"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Sign Out
        </button>
      </nav>
    </aside>
  )
}
