import { NextResponse } from 'next/server'
import type { ZodError } from 'zod'

export interface ApiMeta {
  page?: number
  limit?: number
  total?: number
  totalPages?: number
  [key: string]: unknown
}

export interface ApiEnvelope<T> {
  success: boolean
  data: T | null
  error: {
    code: string
    message: string
    details?: Record<string, string[]>
  } | null
  meta: ApiMeta | null
}

export function apiOk<T>(data: T, meta: ApiMeta | null = null, status = 200) {
  const body: ApiEnvelope<T> = {
    success: true,
    data,
    error: null,
    meta,
  }
  return NextResponse.json(body, { status })
}

export function apiError(
  code: string,
  message: string,
  status = 400,
  details?: Record<string, string[]>,
  extraHeaders?: Record<string, string>,
) {
  const body: ApiEnvelope<null> = {
    success: false,
    data: null,
    error: { code, message, ...(details ? { details } : {}) },
    meta: null,
  }
  return NextResponse.json(body, { status, headers: extraHeaders })
}

export function formatZodError(err: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {}
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root'
    if (!details[key]) details[key] = []
    details[key].push(issue.message)
  }
  return details
}

export async function parseJsonBody<T = unknown>(
  request: Request,
): Promise<{ ok: true; body: T } | { ok: false; response: NextResponse }> {
  try {
    const body = (await request.json()) as T
    return { ok: true, body }
  } catch {
    return {
      ok: false,
      response: apiError('INVALID_JSON', 'Request body must be valid JSON.', 400),
    }
  }
}
