import crypto from 'crypto'
import path from 'path'
import type { Adapter, GeneratedAdapter } from '@payloadcms/plugin-cloud-storage/types'

export interface CloudinaryAdapterOptions {
  cloudName: string
  apiKey: string
  apiSecret: string
  folder?: string
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim(),
  )
}

export function buildCloudinaryPublicId(
  folder: string | undefined,
  prefix: string | undefined,
  filename: string,
): string {
  const cleanFilename = path.posix.basename(filename.replace(/\\/g, '/'))
  const ext = path.posix.extname(cleanFilename)
  const stem = ext ? cleanFilename.slice(0, -ext.length) : cleanFilename
  const safeStem = stem.replace(/[^a-zA-Z0-9._-]+/g, '-')

  const parts = [folder, prefix, safeStem]
    .map((p) => (p ? p.replace(/^\/+|\/+$/g, '') : ''))
    .filter(Boolean)

  return parts.join('/')
}

export function buildCloudinaryDeliveryUrl(params: {
  cloudName: string
  folder?: string
  prefix?: string
  filename: string
}): string {
  const cleanFilename = path.posix.basename(params.filename.replace(/\\/g, '/'))
  const ext = path.posix.extname(cleanFilename)
  const publicId = buildCloudinaryPublicId(params.folder, params.prefix, cleanFilename)
  return `https://res.cloudinary.com/${encodeURIComponent(params.cloudName)}/image/upload/${publicId}${ext}`
}

function signCloudinaryParams(
  params: Record<string, string | number | undefined>,
  apiSecret: string,
): string {
  const serialized = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return crypto
    .createHash('sha1')
    .update(`${serialized}${apiSecret}`)
    .digest('hex')
}

export async function uploadBufferToCloudinary(params: {
  cloudName: string
  apiKey: string
  apiSecret: string
  folder?: string
  prefix?: string
  filename: string
  mimeType: string
  buffer: Buffer
}): Promise<{ publicId: string; secureUrl: string }> {
  const timestamp = Math.floor(Date.now() / 1000)
  const publicId = buildCloudinaryPublicId(params.folder, params.prefix, params.filename)

  const signFields = {
    invalidate: 'true',
    overwrite: 'true',
    public_id: publicId,
    timestamp,
  }
  const signature = signCloudinaryParams(signFields, params.apiSecret)

  const form = new FormData()
  form.append(
    'file',
    new Blob([new Uint8Array(params.buffer)], {
      type: params.mimeType || 'application/octet-stream',
    }),
    params.filename,
  )
  form.append('api_key', params.apiKey)
  form.append('timestamp', String(timestamp))
  form.append('public_id', publicId)
  form.append('overwrite', 'true')
  form.append('invalidate', 'true')
  form.append('signature', signature)

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(params.cloudName)}/image/upload`,
    {
      method: 'POST',
      body: form,
    },
  )

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Cloudinary upload failed (${res.status}): ${errText.slice(0, 240)}`)
  }

  const json = (await res.json()) as { public_id?: string; secure_url?: string }
  return {
    publicId: json.public_id || publicId,
    secureUrl:
      json.secure_url ||
      buildCloudinaryDeliveryUrl({
        cloudName: params.cloudName,
        folder: params.folder,
        prefix: params.prefix,
        filename: params.filename,
      }),
  }
}

async function destroyFromCloudinary(params: {
  cloudName: string
  apiKey: string
  apiSecret: string
  publicId: string
}): Promise<void> {
  const timestamp = Math.floor(Date.now() / 1000)
  const signature = signCloudinaryParams(
    { invalidate: 'true', public_id: params.publicId, timestamp },
    params.apiSecret,
  )

  const body = new URLSearchParams({
    public_id: params.publicId,
    timestamp: String(timestamp),
    api_key: params.apiKey,
    invalidate: 'true',
    signature,
  })

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(params.cloudName)}/image/destroy`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
  )

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Cloudinary delete failed (${res.status}): ${errText.slice(0, 200)}`)
  }
}

export function cloudinaryAdapter(options: CloudinaryAdapterOptions): Adapter {
  const { cloudName, apiKey, apiSecret, folder = 'nexastore' } = options

  return ({ prefix }): GeneratedAdapter => ({
    name: 'cloudinary',
    handleUpload: async ({ file, data }) => {
      const targetPrefix =
        (typeof (data as { prefix?: unknown } | undefined)?.prefix === 'string'
          ? (data as { prefix: string }).prefix
          : undefined) ?? prefix

      await uploadBufferToCloudinary({
        cloudName,
        apiKey,
        apiSecret,
        folder,
        prefix: targetPrefix,
        filename: file.filename,
        mimeType: file.mimeType,
        buffer: file.buffer,
      })
    },
    handleDelete: async ({ doc, filename }) => {
      const publicId = buildCloudinaryPublicId(folder, doc.prefix ?? prefix, filename)
      await destroyFromCloudinary({ cloudName, apiKey, apiSecret, publicId })
    },
    deleteFile: async ({ storageFilePath }) => {
      const cleanName = path.posix.basename(storageFilePath.replace(/\\/g, '/'))
      const dir = path.posix.dirname(storageFilePath.replace(/\\/g, '/'))
      const resolvedPrefix = dir && dir !== '.' ? dir : prefix
      const publicId = buildCloudinaryPublicId(folder, resolvedPrefix, cleanName)
      await destroyFromCloudinary({ cloudName, apiKey, apiSecret, publicId })
    },
    copyFile: async ({ from, to }) => {
      const fromUrl = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${buildCloudinaryPublicId(folder, undefined, from)}${path.posix.extname(from)}`
      const res = await fetch(fromUrl)
      if (!res.ok) {
        throw new Error(`Cloudinary copy source fetch failed (${res.status})`)
      }
      const buffer = Buffer.from(await res.arrayBuffer())
      await uploadBufferToCloudinary({
        cloudName,
        apiKey,
        apiSecret,
        folder,
        filename: to,
        mimeType: res.headers.get('content-type') || 'application/octet-stream',
        buffer,
      })
    },
    generateURL: ({ filename, prefix: urlPrefix }) =>
      buildCloudinaryDeliveryUrl({
        cloudName,
        folder,
        prefix: urlPrefix ?? prefix,
        filename,
      }),
    staticHandler: async (_req, { params }) => {
      const url = buildCloudinaryDeliveryUrl({
        cloudName,
        folder,
        prefix: params.prefix ?? prefix,
        filename: params.filename,
      })
      return Response.redirect(url, 302)
    },
  })
}
