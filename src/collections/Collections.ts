import type { CollectionConfig } from 'payload'
import { CATALOG_ROLES, hasAppRole, isCmsAdmin, isCmsOrRole } from '@/access/roles'
import {
  revalidateCollectionAfterChange,
  revalidateCollectionAfterDelete,
} from '@/hooks/revalidate'

export const Collections: CollectionConfig = {
  slug: 'collections',
  orderable: true,
  admin: {
    useAsTitle: 'name',
    group: 'Catalog',
    defaultColumns: ['name', 'slug', 'isFeatured', 'isActive', 'updatedAt'],
  },
  access: {
    read: ({ req }) => {
      if (isCmsAdmin(req) || hasAppRole(req, CATALOG_ROLES)) return true
      return { isActive: { equals: true } }
    },
    create: isCmsOrRole(CATALOG_ROLES),
    update: isCmsOrRole(CATALOG_ROLES),
    delete: isCmsOrRole(['super_admin', 'admin']),
  },
  hooks: {
    afterChange: [revalidateCollectionAfterChange],
    afterDelete: [revalidateCollectionAfterDelete],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'slug', type: 'slug', useAsSlug: 'name' },
    { name: 'tagline', type: 'text' },
    { name: 'description', type: 'textarea' },
    { name: 'image', type: 'upload', relationTo: 'media' },
    {
      name: 'isFeatured',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar' },
    },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar' },
    },
    {
      type: 'collapsible',
      label: 'SEO Metadata',
      admin: { initCollapsed: true },
      fields: [
        { name: 'seoTitle', type: 'text' },
        { name: 'seoDescription', type: 'textarea' },
      ],
    },
  ],
  timestamps: true,
}
