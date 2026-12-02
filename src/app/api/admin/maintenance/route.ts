import { z } from 'zod'
import { apiError, apiOk, parseJsonBody } from '@/lib/api-response'
import { appAuth } from '@/lib/app-auth'
import { getDevEmailPreviews } from '@/lib/commerce/email'
import { releaseExpiredReservations } from '@/lib/commerce/inventory'
import {
  runAbandonedCartRecovery,
  runPostDeliveryReviewRequests,
} from '@/lib/commerce/lifecycle'
import { hasPermission } from '@/lib/commerce/rbac'
import { getDevWhatsAppPreviews } from '@/lib/commerce/whatsapp'

const runJobSchema = z.object({
  job: z.enum(['release_reservations', 'abandoned_carts', 'review_requests']),
})

export async function GET() {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'settings:manage')) {
    return apiError('FORBIDDEN', 'Admin permissions required.', 403)
  }

  return apiOk({
    devEmailCount: getDevEmailPreviews().length,
    devWhatsAppCount: getDevWhatsAppPreviews().length,
    recentEmails: getDevEmailPreviews().slice(0, 10),
    recentWhatsApps: getDevWhatsAppPreviews(10),
    integrations: {
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      whatsappConfigured: Boolean(process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_TOKEN),
      cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
      shiprocketConfigured: Boolean(
        process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD,
      ),
      metaCapiConfigured: Boolean(
        process.env.NEXT_PUBLIC_META_PIXEL_ID && process.env.META_CAPI_ACCESS_TOKEN,
      ),
      cloudinaryConfigured: Boolean(
        process.env.CLOUDINARY_CLOUD_NAME &&
          process.env.CLOUDINARY_API_KEY &&
          process.env.CLOUDINARY_API_SECRET,
      ),
      vercelBlobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
    },
  })
}

export async function POST(request: Request) {
  const user = await appAuth.getCurrentUser()
  if (!user || !hasPermission(user.role, 'settings:manage')) {
    return apiError('FORBIDDEN', 'Admin permissions required.', 403)
  }

  const parsedBody = await parseJsonBody(request)
  if (!parsedBody.ok) return parsedBody.response

  const validation = runJobSchema.safeParse(parsedBody.body)
  if (!validation.success) {
    return apiError('VALIDATION_ERROR', 'Invalid maintenance job.', 422)
  }

  switch (validation.data.job) {
    case 'release_reservations': {
      const releasedCount = await releaseExpiredReservations()
      return apiOk({ job: 'release_reservations', releasedCount })
    }
    case 'abandoned_carts': {
      const stats = await runAbandonedCartRecovery()
      return apiOk({ job: 'abandoned_carts', ...stats })
    }
    case 'review_requests': {
      const stats = await runPostDeliveryReviewRequests()
      return apiOk({ job: 'review_requests', ...stats })
    }
  }
}
