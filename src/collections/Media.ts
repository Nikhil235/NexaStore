import path from 'path'
import type { CollectionConfig } from 'payload'

import { createFolderField, createTagField } from 'payload'
import { ADMIN_ROLES, CATALOG_ROLES, isCmsOrRole } from '@/access/roles'
import {
  revalidateMediaAfterChange,
  revalidateMediaAfterDelete,
} from '@/hooks/revalidate'
import { isCloudinaryConfigured } from '@/lib/storage/cloudinary-adapter'

const hasCloudMedia =
  isCloudinaryConfigured() || Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read: () => true,
    create: isCmsOrRole(CATALOG_ROLES),
    update: isCmsOrRole(CATALOG_ROLES),
    delete: isCmsOrRole(ADMIN_ROLES),
  },
  hooks: {
    afterChange: [revalidateMediaAfterChange],
    afterDelete: [revalidateMediaAfterDelete],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    createFolderField({ relationTo: 'folders' }),
    createTagField({ relationTo: 'tags' }),
  ],
  upload: {
    ...(hasCloudMedia
      ? { disableLocalStorage: true }
      : { staticDir: path.resolve(process.cwd(), 'media') }),
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'public, max-age=3600, s-maxage=3600')
      return headers
    },
  },
}
