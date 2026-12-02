import 'server-only'
import { getPayloadClient } from '@/lib/payload'

export async function writeAuditLog(entry: {
  actorId?: string | null
  actorEmail: string
  actorRole: string
  action: string
  entityType: string
  entityId: string
  summary: string
  before?: unknown
  after?: unknown
}) {
  try {
    const payload = await getPayloadClient()
    await payload.create({
      collection: 'audit-logs',
      overrideAccess: true,
      data: {
        ...(entry.actorId ? { actor: entry.actorId } : {}),
        actorEmail: entry.actorEmail,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        summary: entry.summary,
        ...(entry.before !== undefined ? { before: entry.before as Record<string, unknown> } : {}),
        ...(entry.after !== undefined ? { after: entry.after as Record<string, unknown> } : {}),
      },
    })
  } catch {
    // Never break primary transaction on audit telemetry error
  }
}
