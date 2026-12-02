import { NextRequest } from 'next/server'
import { apiError, apiOk } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { clearDevEmailPreviews, getDevEmailPreviews } from '@/lib/commerce/email'
import { isStaffRole } from '@/lib/commerce/rbac'

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return apiError('NOT_FOUND', 'Not found.', 404)
  }

  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Authentication required.', 401)
  }
  if (!isStaffRole(user.role)) {
    return apiError('FORBIDDEN', 'Staff permissions required.', 403)
  }

  const previews = getDevEmailPreviews()
  const url = new URL(request.url)
  const id = url.searchParams.get('id')
  const format = url.searchParams.get('format')

  if (id) {
    const match = previews.find((item) => item.id === id)
    if (!match) {
      return apiError('NOT_FOUND', 'Email preview not found.', 404)
    }
    if (format === 'html') {
      return new Response(match.html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      })
    }
    return apiOk({ email: match })
  }

  return apiOk({
    count: previews.length,
    emails: previews.map((item) => ({
      id: item.id,
      to: item.to,
      subject: item.subject,
      eventType: item.eventType,
      orderNumber: item.orderNumber,
      idempotencyKey: item.idempotencyKey,
      provider: item.provider,
      createdAt: item.createdAt,
      previewUrl: `/api/admin/dev-emails?id=${encodeURIComponent(item.id)}&format=html`,
    })),
  })
}

export async function DELETE() {
  if (process.env.NODE_ENV === 'production') {
    return apiError('NOT_FOUND', 'Not found.', 404)
  }

  const user = await appAuth.getCurrentUser()
  if (!user) {
    return apiError('UNAUTHORIZED', 'Authentication required.', 401)
  }
  if (!isStaffRole(user.role)) {
    return apiError('FORBIDDEN', 'Staff permissions required.', 403)
  }

  clearDevEmailPreviews()
  return apiOk({ cleared: true })
}
