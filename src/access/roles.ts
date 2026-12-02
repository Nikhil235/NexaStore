import type { Access, FieldAccess, PayloadRequest } from 'payload'

export type AppRole =
  | 'customer'
  | 'super_admin'
  | 'admin'
  | 'inventory_manager'
  | 'support_agent'

export const ALL_STAFF_ROLES: AppRole[] = [
  'super_admin',
  'admin',
  'inventory_manager',
  'support_agent',
]

export const ADMIN_ROLES: AppRole[] = ['super_admin', 'admin']
export const CATALOG_ROLES: AppRole[] = ['super_admin', 'admin', 'inventory_manager']
export const ORDER_ROLES: AppRole[] = [
  'super_admin',
  'admin',
  'support_agent',
  'inventory_manager',
]
export const SUPPORT_ROLES: AppRole[] = ['super_admin', 'admin', 'support_agent']
export const SUPER_ADMIN_ROLES: AppRole[] = ['super_admin']

interface AppUserShape {
  id: string | number
  collection?: string
  role?: AppRole | null
  status?: 'active' | 'blocked' | null
  email?: string
}

export function isCmsAdmin(req?: PayloadRequest | null): boolean {
  return req?.user?.collection === 'admins'
}

export function getAppUser(req?: PayloadRequest | null): AppUserShape | null {
  const user = req?.user as AppUserShape | undefined | null
  if (!user || user.collection !== 'users') return null
  return user
}

export function isActiveAppUser(req?: PayloadRequest | null): boolean {
  const user = getAppUser(req)
  if (!user) return false
  return user.status !== 'blocked'
}

export function hasAppRole(req: PayloadRequest | undefined | null, roles: AppRole[]): boolean {
  const user = getAppUser(req)
  if (!user || user.status === 'blocked') return false
  return Boolean(user.role && roles.includes(user.role))
}

export function isCmsOrRole(roles: AppRole[]): Access {
  return ({ req }) => isCmsAdmin(req) || hasAppRole(req, roles)
}

export function isCmsOrRoleField(roles: AppRole[]): FieldAccess {
  return ({ req }) => isCmsAdmin(req) || hasAppRole(req, roles)
}

export function ownOrCmsOrRole(ownerField: string, roles: AppRole[]): Access {
  return ({ req }) => {
    if (isCmsAdmin(req) || hasAppRole(req, roles)) return true
    const user = getAppUser(req)
    if (!user || user.status === 'blocked') return false
    return {
      [ownerField]: {
        equals: user.id,
      },
    }
  }
}

export function selfOrCmsOrRole(roles: AppRole[]): Access {
  return ({ req }) => {
    if (isCmsAdmin(req) || hasAppRole(req, roles)) return true
    const user = getAppUser(req)
    if (!user || user.status === 'blocked') return false
    return {
      id: {
        equals: user.id,
      },
    }
  }
}

export function extractRelationId(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'string' || typeof id === 'number') return id
  }
  return null
}
