import type { AdminPermission } from '@/lib/commerce/rbac'

export type DashboardNavIconKey =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'coupons'
  | 'reviews'
  | 'inquiries'
  | 'content'
  | 'settings'
  | 'audit'

export interface DashboardNavItem {
  label: string
  href: string
  icon: DashboardNavIconKey
  group: 'Operations' | 'Catalog' | 'Growth & Care' | 'System'
  permission: AdminPermission
}

export const DASHBOARD_NAV_ITEMS: DashboardNavItem[] = [
  {
    label: 'Overview',
    href: '/dashboard',
    icon: 'overview',
    group: 'Operations',
    permission: 'dashboard:view',
  },
  {
    label: 'Orders',
    href: '/dashboard/orders',
    icon: 'orders',
    group: 'Operations',
    permission: 'orders:read',
  },
  {
    label: 'Products',
    href: '/dashboard/products',
    icon: 'products',
    group: 'Catalog',
    permission: 'products:read',
  },
  {
    label: 'Inventory',
    href: '/dashboard/inventory',
    icon: 'inventory',
    group: 'Catalog',
    permission: 'inventory:read',
  },
  {
    label: 'Customers',
    href: '/dashboard/customers',
    icon: 'customers',
    group: 'Growth & Care',
    permission: 'customers:read',
  },
  {
    label: 'Coupons',
    href: '/dashboard/coupons',
    icon: 'coupons',
    group: 'Growth & Care',
    permission: 'coupons:manage',
  },
  {
    label: 'Reviews',
    href: '/dashboard/reviews',
    icon: 'reviews',
    group: 'Growth & Care',
    permission: 'reviews:moderate',
  },
  {
    label: 'Inquiries & Leads',
    href: '/dashboard/inquiries',
    icon: 'inquiries',
    group: 'Growth & Care',
    permission: 'customers:read',
  },
  {
    label: 'Content & Media',
    href: '/dashboard/content',
    icon: 'content',
    group: 'System',
    permission: 'content:manage',
  },
  {
    label: 'Settings',
    href: '/dashboard/settings',
    icon: 'settings',
    group: 'System',
    permission: 'settings:manage',
  },
  {
    label: 'Audit & Webhooks',
    href: '/dashboard/audit-logs',
    icon: 'audit',
    group: 'System',
    permission: 'audit:read',
  },
]
