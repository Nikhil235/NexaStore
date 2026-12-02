import 'server-only'
import { redirect } from 'next/navigation'
import { appAuth, type AppSessionUser } from '@/lib/app-auth'
import { getRoleLabel, hasPermission, isStaffRole, type AdminPermission } from '@/lib/commerce/rbac'
import type { AppRole } from '@/access/roles'

export interface SerializedStaffUser {
  id: string
  name: string
  email: string
  role: AppRole
  roleLabel: string
}

export function serializeStaffUser(user: AppSessionUser): SerializedStaffUser {
  return {
    id: String(user.id),
    name: user.name || user.email,
    email: user.email,
    role: user.role,
    roleLabel: getRoleLabel(user.role),
  }
}

export async function requireDashboardStaff(pathname = '/dashboard'): Promise<AppSessionUser> {
  const user = await appAuth.getCurrentUser()
  if (!user) {
    redirect(`/login?redirect=${encodeURIComponent(pathname)}`)
  }
  if (!isStaffRole(user.role)) {
    redirect('/login?error=staff_required')
  }
  return user
}

export async function checkDashboardPermission(
  permission: AdminPermission,
  pathname = '/dashboard',
): Promise<{
  user: AppSessionUser
  allowed: boolean
}> {
  const user = await requireDashboardStaff(pathname)
  return {
    user,
    allowed: hasPermission(user.role, permission),
  }
}
