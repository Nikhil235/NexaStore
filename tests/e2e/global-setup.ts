import { QA_BASE_URL } from '../helpers/test-base'

export default async function globalSetup() {
  const res = await fetch(`${QA_BASE_URL}/api/health`)
  if (!res.ok) {
    throw new Error(`[globalSetup] /api/health returned ${res.status}`)
  }
  const json = (await res.json()) as {
    success?: boolean
    data?: { status?: string; database?: string; productCount?: number }
  }
  if (!json.success || json.data?.database !== 'connected') {
    throw new Error(`[globalSetup] Unhealthy test server response: ${JSON.stringify(json)}`)
  }
}
