import type { CollectionConfig } from 'payload'
import { CATALOG_ROLES, isCmsAdmin, isCmsOrRole, hasAppRole } from '@/access/roles'
import { revalidateBrandAfterChange, revalidateBrandAfterDelete } from '@/hooks/revalidate'

export const Brands: CollectionConfig = {
  slug: 'brands',
  admin: {
    useAsTitle: 'name',
    group: 'Catalog',
    defaultColumns: ['name', 'slug', 'isActive', 'updatedAt'],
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
    afterChange: [revalidateBrandAfterChange],
    afterDelete: [revalidateBrandAfterDelete],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'slug', type: 'slug', useAsSlug: 'name' },
    { name: 'description', type: 'textarea' },
    { name: 'logo', type: 'upload', relationTo: 'media' },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar' },
    },
  ],
  timestamps: true,
}
