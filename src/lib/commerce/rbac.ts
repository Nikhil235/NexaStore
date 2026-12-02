import type { AppRole } from '@/access/roles'

export type AdminPermission =
  | 'dashboard:view'
  | 'analytics:view'
  | 'products:read'
  | 'products:write'
  | 'inventory:read'
  | 'inventory:write'
  | 'orders:read'
  | 'orders:fulfill'
  | 'orders:refund'
  | 'coupons:manage'
  | 'customers:read'
  | 'customers:manage'
  | 'reviews:moderate'
  | 'content:manage'
  | 'settings:manage'
  | 'audit:read'
  | 'roles:assign'

const ROLE_PERMISSIONS: Record<AppRole, AdminPermission[]> = {
  customer: [],
  support_agent: [
    'dashboard:view',
    'orders:read',
    'orders:fulfill',
    'customers:read',
    'reviews:moderate',
  ],
  inventory_manager: [
    'dashboard:view',
    'analytics:view',
    'products:read',
    'products:write',
    'inventory:read',
    'inventory:write',
    'orders:read',
  ],
  admin: [
    'dashboard:view',
    'analytics:view',
    'products:read',
    'products:write',
    'inventory:read',
    'inventory:write',
    'orders:read',
    'orders:fulfill',
    'orders:refund',
    'coupons:manage',
    'customers:read',
    'customers:manage',
    'reviews:moderate',
    'content:manage',
    'settings:manage',
    'audit:read',
  ],
  super_admin: [
    'dashboard:view',
    'analytics:view',
    'products:read',
    'products:write',
    'inventory:read',
    'inventory:write',
    'orders:read',
    'orders:fulfill',
    'orders:refund',
    'coupons:manage',
    'customers:read',
    'customers:manage',
    'reviews:moderate',
    'content:manage',
    'settings:manage',
    'audit:read',
    'roles:assign',
  ],
}

export function hasPermission(role: AppRole | undefined | null, permission: AdminPermission): boolean {
  if (!role) return false
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false
}

export function isStaffRole(role: AppRole | undefined | null): boolean {
  return hasPermission(role, 'dashboard:view')
}

export function getRoleLabel(role: AppRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin'
    case 'admin':
      return 'Store Admin'
    case 'inventory_manager':
      return 'Inventory Manager'
    case 'support_agent':
      return 'Support Agent'
    default:
      return 'Customer'
  }
}
