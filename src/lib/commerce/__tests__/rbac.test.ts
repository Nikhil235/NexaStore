import { describe, expect, it } from 'vitest'
import type { AppRole } from '@/access/roles'
import { getRoleLabel, hasPermission, isStaffRole, type AdminPermission } from '../rbac'

const ALL_PERMISSIONS: AdminPermission[] = [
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
]

describe('Dashboard RBAC permission matrix', () => {
  it('denies all dashboard permissions to customers and unauthenticated roles', () => {
    expect(isStaffRole('customer')).toBe(false)
    expect(isStaffRole(null)).toBe(false)
    expect(isStaffRole(undefined)).toBe(false)
    for (const perm of ALL_PERMISSIONS) {
      expect(hasPermission('customer', perm)).toBe(false)
    }
  })

  it('grants support_agent strictly support, order fulfillment, customer read, and review moderation', () => {
    expect(isStaffRole('support_agent')).toBe(true)
    const allowed: AdminPermission[] = [
      'dashboard:view',
      'orders:read',
      'orders:fulfill',
      'customers:read',
      'reviews:moderate',
    ]
    for (const perm of ALL_PERMISSIONS) {
      expect(hasPermission('support_agent', perm)).toBe(allowed.includes(perm))
    }
  })

  it('grants inventory_manager catalog, inventory, analytics, and read-only orders', () => {
    expect(isStaffRole('inventory_manager')).toBe(true)
    const allowed: AdminPermission[] = [
      'dashboard:view',
      'analytics:view',
      'products:read',
      'products:write',
      'inventory:read',
      'inventory:write',
      'orders:read',
    ]
    for (const perm of ALL_PERMISSIONS) {
      expect(hasPermission('inventory_manager', perm)).toBe(allowed.includes(perm))
    }
  })

  it('grants admin everything except roles:assign', () => {
    expect(isStaffRole('admin')).toBe(true)
    for (const perm of ALL_PERMISSIONS) {
      expect(hasPermission('admin', perm)).toBe(perm !== 'roles:assign')
    }
  })

  it('grants super_admin every permission including roles:assign', () => {
    expect(isStaffRole('super_admin')).toBe(true)
    for (const perm of ALL_PERMISSIONS) {
      expect(hasPermission('super_admin', perm)).toBe(true)
    }
  })

  it('formats human-readable role labels', () => {
    const cases: Array<[AppRole, string]> = [
      ['super_admin', 'Super Admin'],
      ['admin', 'Store Admin'],
      ['inventory_manager', 'Inventory Manager'],
      ['support_agent', 'Support Agent'],
      ['customer', 'Customer'],
    ]
    for (const [role, label] of cases) {
      expect(getRoleLabel(role)).toBe(label)
    }
  })
})
