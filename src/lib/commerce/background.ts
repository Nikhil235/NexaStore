import 'server-only'
import { after } from 'next/server'

/**
 * Runs non-blocking side effects (emails, stock display sync, analytics) after the HTTP
 * response is flushed using Next.js `after()` in production/dev, while awaiting directly in
 * `NODE_ENV === 'test'` so unit and API integration tests remain deterministic.
 */
export async function runInBackground(task: () => Promise<unknown>): Promise<void> {
  if (process.env.NODE_ENV === 'test') {
    await task()
    return
  }
  try {
    after(async () => {
      try {
        await task()
      } catch {
        // Non-fatal background task
      }
    })
  } catch {
    // Fallback when invoked outside a Next.js request lifecycle (e.g. CLI scripts)
    void task().catch(() => {})
  }
}
