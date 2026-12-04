import 'server-only'
import { cookies } from 'next/headers'
import { getPayloadClient } from './payload'
import { verifyTotpCode } from './commerce/totp'
import type { AppRole } from '@/access/roles'

export class TotpAuthError extends Error {
  constructor(
    public code: 'TOTP_REQUIRED' | 'INVALID_TOTP',
    message: string,
  ) {
    super(message)
    this.name = 'TotpAuthError'
  }
}

export const APP_SESSION_COOKIE = 'app-session'
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7 // 7 days

export interface AppSessionUser {
  id: string
  collection: 'users'
  email: string
  name: string
  phone?: string | null
  role: AppRole
  status: 'active' | 'blocked'
  emailVerified?: boolean | null
  gstin?: string | null
  addresses?: Array<{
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
  }> | null
  wishlist?: Array<string | { id: string }> | null
}

export function createAppAuth(appUserCollection: 'users' = 'users') {
  async function getCurrentUser(): Promise<AppSessionUser | null> {
    const cookieStore = await cookies()
    const token = cookieStore.get(APP_SESSION_COOKIE)?.value
    if (!token) return null

    try {
      const payload = await getPayloadClient()
      // Strictly isolate app-session token; never forward ambient headers/cookies
      const authHeaders = new Headers({ Authorization: `JWT ${token}` })
      const { user } = await payload.auth({ headers: authHeaders })
      if (!user || user.collection !== appUserCollection) return null
      const typed = user as unknown as AppSessionUser
      if (typed.status === 'blocked') return null
      return typed
    } catch {
      return null
    }
  }

  async function setSessionCookie(token: string) {
    const cookieStore = await cookies()
    cookieStore.set(APP_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    })
  }

  async function clearSessionCookie() {
    const cookieStore = await cookies()
    cookieStore.set(APP_SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    })
  }

  async function login(email: string, password: string, totpCode?: string) {
    const payload = await getPayloadClient()
    const result = await payload.login({
      collection: appUserCollection,
      depth: 0,
      data: {
        email: email.trim().toLowerCase(),
        password,
      },
    })

    const user = result.user as unknown as AppSessionUser | undefined
    if (!result.token || !user) {
      throw new Error('Invalid email or password')
    }
    if (user.status === 'blocked') {
      throw new Error('This account has been suspended. Please contact NexaStore concierge.')
    }

    const needsTotp = Boolean((user as unknown as Record<string, unknown>)?.totpEnabled)
    if (needsTotp) {
      const fullUser = (await payload.findByID({
        collection: appUserCollection,
        id: user.id,
        overrideAccess: true,
        depth: 0,
      })) as unknown as { totpEnabled?: boolean | null; totpSecret?: string | null } | null

      if (fullUser?.totpEnabled && typeof fullUser.totpSecret === 'string' && fullUser.totpSecret) {
        const cleanTotp = totpCode?.trim() ?? ''
        if (!cleanTotp) {
          throw new TotpAuthError(
            'TOTP_REQUIRED',
            'Enter the 6-digit code from your authenticator app.',
          )
        }
        if (!verifyTotpCode(fullUser.totpSecret, cleanTotp)) {
          throw new TotpAuthError(
            'INVALID_TOTP',
            'Invalid or expired 6-digit authenticator code.',
          )
        }
      }
    }

    await setSessionCookie(result.token)
    return { user, token: result.token }
  }

  async function logout() {
    await clearSessionCookie()
  }

  return {
    collection: appUserCollection,
    getCurrentUser,
    setSessionCookie,
    clearSessionCookie,
    login,
    logout,
  }
}

export const appAuth = createAppAuth('users')

export function sanitizePublicUser(user: AppSessionUser) {
  const wishlistIds = (user.wishlist ?? []).map((item) =>
    typeof item === 'string' ? item : item.id,
  )
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone ?? '',
    role: user.role,
    status: user.status,
    emailVerified: Boolean(user.emailVerified),
    gstin: user.gstin ?? '',
    addresses: user.addresses ?? [],
    wishlistIds,
  }
}
