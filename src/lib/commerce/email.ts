import 'server-only'
import { getPayloadClient } from '@/lib/payload'
import { writeAuditLog } from './audit'
import { getCachedStoreSettings } from './cache'
import type { EmailStoreContext } from './email-templates'

export interface EmailPayload {
  to: string
  subject: string
  html: string
  text?: string
  idempotencyKey?: string
  eventType?: string
  orderNumber?: string
  retryDelayMs?: number
}

export interface EmailSendResult {
  delivered: boolean
  deduplicated?: boolean
  provider: 'resend' | 'dev_console_adapter' | 'disabled'
  messageId?: string
  error?: string
}

export interface DevEmailPreview {
  id: string
  to: string
  subject: string
  html: string
  text?: string
  eventType?: string
  orderNumber?: string
  idempotencyKey?: string
  provider: 'dev_console_adapter' | 'resend'
  createdAt: string
}

const MAX_DEV_PREVIEWS = 50
const MAX_SEND_RETRIES = 2
const REQUEST_TIMEOUT_MS = 10_000

const globalForEmail = globalThis as unknown as {
  __nexaDevEmails?: DevEmailPreview[]
  __nexaSentEmailKeys?: Set<string>
}

function getSentKeyCache(): Set<string> {
  if (!globalForEmail.__nexaSentEmailKeys) {
    globalForEmail.__nexaSentEmailKeys = new Set<string>()
  }
  return globalForEmail.__nexaSentEmailKeys
}

function getDevEmailStore(): DevEmailPreview[] {
  if (!globalForEmail.__nexaDevEmails) {
    globalForEmail.__nexaDevEmails = []
  }
  return globalForEmail.__nexaDevEmails
}

export function getDevEmailPreviews(): DevEmailPreview[] {
  return [...getDevEmailStore()]
}

export function clearDevEmailPreviews(): void {
  globalForEmail.__nexaDevEmails = []
}

export function resetEmailDedupeCache(): void {
  globalForEmail.__nexaSentEmailKeys = new Set<string>()
}

function recordDevEmailPreview(entry: Omit<DevEmailPreview, 'id' | 'createdAt'>): void {
  if (process.env.NODE_ENV === 'production') return
  const store = getDevEmailStore()
  store.unshift({
    ...entry,
    id: `dev-email-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  })
  if (store.length > MAX_DEV_PREVIEWS) {
    store.length = MAX_DEV_PREVIEWS
  }
}

async function hasEmailAlreadySent(idempotencyKey?: string): Promise<boolean> {
  if (!idempotencyKey) return false
  const cache = getSentKeyCache()
  if (cache.has(idempotencyKey)) return true

  try {
    const payload = await getPayloadClient()
    const existing = await payload.find({
      collection: 'audit-logs',
      overrideAccess: true,
      limit: 1,
      where: {
        and: [
          { entityType: { equals: 'email' } },
          { entityId: { equals: idempotencyKey } },
          { action: { equals: 'email_dispatched' } },
        ],
      },
    })
    if (existing.totalDocs > 0) {
      cache.add(idempotencyKey)
      return true
    }
  } catch {
    // Fail-open when DB context is unavailable (e.g. unit tests)
  }

  return false
}

async function markEmailSent(params: {
  idempotencyKey?: string
  to: string
  subject: string
  eventType?: string
  orderNumber?: string
  provider: 'resend' | 'dev_console_adapter'
  messageId?: string
}): Promise<void> {
  if (params.idempotencyKey) {
    getSentKeyCache().add(params.idempotencyKey)
    await writeAuditLog({
      actorEmail: params.to,
      actorRole: 'system',
      action: 'email_dispatched',
      entityType: 'email',
      entityId: params.idempotencyKey,
      summary: `${params.eventType || 'transactional'} (${params.provider}) -> ${params.subject}`,
      after: {
        provider: params.provider,
        eventType: params.eventType,
        orderNumber: params.orderNumber,
        messageId: params.messageId,
      },
    })
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function computeRetryDelay(attempt: number, retryAfterHeader: string | null, overrideMs?: number): number {
  if (typeof overrideMs === 'number') return Math.max(0, overrideMs)
  if (process.env.NODE_ENV === 'test') return 0
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader)
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(2000, Math.round(seconds * 1000))
    }
  }
  return 400 * (attempt + 1)
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500
}

export async function buildEmailStoreContext(requestOrigin?: string): Promise<EmailStoreContext> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || requestOrigin?.trim() || undefined
  try {
    const settings = await getCachedStoreSettings()
    return {
      storeName: settings.storeName || 'NexaStore India',
      tagline: settings.tagline || 'Curated Tech & Everyday Carry',
      supportEmail: settings.supportEmail || 'concierge@nexastore.in',
      supportPhone: settings.supportPhone || '+91 80 4123 9800',
      warehouseCity: settings.warehouseCity || 'Bengaluru',
      warehouseAddress: settings.warehouseAddress || undefined,
      storeGstin: settings.storeGstin || '29AABCN4821M1Z5',
      siteUrl,
    }
  } catch {
    return {
      storeName: 'NexaStore India',
      tagline: 'Curated Tech & Everyday Carry',
      supportEmail: 'concierge@nexastore.in',
      supportPhone: '+91 80 4123 9800',
      warehouseCity: 'Bengaluru',
      storeGstin: '29AABCN4821M1Z5',
      siteUrl,
    }
  }
}

export async function sendTransactionalEmail(email: EmailPayload): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from =
    process.env.EMAIL_FROM?.trim() || 'NexaStore Concierge <concierge@nexastore.in>'
  const defaultProvider: EmailSendResult['provider'] = apiKey
    ? 'resend'
    : process.env.NODE_ENV !== 'production'
      ? 'dev_console_adapter'
      : 'disabled'

  if (await hasEmailAlreadySent(email.idempotencyKey)) {
    console.info(
      `[EMAIL DEDUPED] key=${email.idempotencyKey} event=${email.eventType || 'generic'} order=${email.orderNumber || '-'}`,
    )
    return {
      delivered: false,
      deduplicated: true,
      provider: defaultProvider,
    }
  }

  if (apiKey) {
    let lastError = 'Unknown Resend error'

    for (let attempt = 0; attempt <= MAX_SEND_RETRIES; attempt++) {
      try {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        }
        if (email.idempotencyKey) {
          headers['Idempotency-Key'] = email.idempotencyKey
        }

        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            from,
            to: [email.to],
            subject: email.subject,
            html: email.html,
            ...(email.text ? { text: email.text } : {}),
          }),
        })

        if (response.ok) {
          let messageId: string | undefined
          try {
            const payload = (await response.json()) as { id?: string }
            messageId = payload?.id
          } catch {
            // Optional JSON body
          }

          await markEmailSent({
            idempotencyKey: email.idempotencyKey,
            to: email.to,
            subject: email.subject,
            eventType: email.eventType,
            orderNumber: email.orderNumber,
            provider: 'resend',
            messageId,
          })
          recordDevEmailPreview({
            to: email.to,
            subject: email.subject,
            html: email.html,
            text: email.text,
            eventType: email.eventType,
            orderNumber: email.orderNumber,
            idempotencyKey: email.idempotencyKey,
            provider: 'resend',
          })

          return {
            delivered: true,
            provider: 'resend',
            messageId,
          }
        }

        const errorBody = await response.text().catch(() => '')
        lastError = `Resend HTTP ${response.status}${errorBody ? `: ${errorBody.slice(0, 200)}` : ''}`

        if (isRetryableStatus(response.status) && attempt < MAX_SEND_RETRIES) {
          const delayMs = computeRetryDelay(
            attempt,
            response.headers.get('retry-after'),
            email.retryDelayMs,
          )
          await sleep(delayMs)
          continue
        }

        console.error(
          `[EMAIL FAILED] provider=resend status=${response.status} event=${email.eventType || 'generic'} order=${email.orderNumber || '-'} error="${lastError}"`,
        )
        return {
          delivered: false,
          provider: 'resend',
          error: lastError,
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error calling Resend'
        if (attempt < MAX_SEND_RETRIES) {
          const delayMs = computeRetryDelay(attempt, null, email.retryDelayMs)
          await sleep(delayMs)
          continue
        }
        console.error(
          `[EMAIL FAILED] provider=resend event=${email.eventType || 'generic'} order=${email.orderNumber || '-'} error="${lastError}"`,
        )
        return {
          delivered: false,
          provider: 'resend',
          error: lastError,
        }
      }
    }

    return {
      delivered: false,
      provider: 'resend',
      error: lastError,
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    recordDevEmailPreview({
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      eventType: email.eventType,
      orderNumber: email.orderNumber,
      idempotencyKey: email.idempotencyKey,
      provider: 'dev_console_adapter',
    })
    await markEmailSent({
      idempotencyKey: email.idempotencyKey,
      to: email.to,
      subject: email.subject,
      eventType: email.eventType,
      orderNumber: email.orderNumber,
      provider: 'dev_console_adapter',
    })

    // Never log reset tokens or full HTML bodies to stdout
    console.info(
      `[DEV-ONLY EMAIL — PREVIEW CACHED (configure RESEND_API_KEY)] To=${email.to} Event=${email.eventType || 'generic'} Subject="${email.subject}"`,
    )
    return { delivered: false, provider: 'dev_console_adapter' }
  }

  console.warn(
    `[EMAIL DISABLED] RESEND_API_KEY is not configured; email "${email.subject}" (${email.eventType || 'generic'}) was not sent.`,
  )
  return { delivered: false, provider: 'disabled' }
}
