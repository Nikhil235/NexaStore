import 'server-only'

export async function reportOperationalAlert(params: {
  severity: 'warn' | 'error' | 'critical'
  source: string
  message: string
  context?: Record<string, unknown>
}) {
  const payload = {
    severity: params.severity,
    source: params.source,
    message: params.message,
    context: params.context ?? {},
    timestamp: new Date().toISOString(),
  }

  console.error(`[ALERT:${params.severity.toUpperCase()}] ${params.source}: ${params.message}`)

  const webhookUrl = process.env.ERROR_WEBHOOK_URL?.trim()
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[NexaStore ${params.severity.toUpperCase()}] ${params.source}: ${params.message}`,
          ...payload,
        }),
        signal: AbortSignal.timeout(4000),
      })
    } catch {
      // Never throw from observability reporter
    }
  }
}
