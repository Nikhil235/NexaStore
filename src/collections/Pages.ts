import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, hasAppRole, isCmsAdmin, isCmsOrRole } from '@/access/roles'
import { revalidatePageAfterChange, revalidatePageAfterDelete } from '@/hooks/revalidate'

export const Pages: CollectionConfig = {
  slug: 'pages',
  versions: {
    drafts: true,
  },
  admin: {
    useAsTitle: 'title',
    group: 'Content',
    defaultColumns: ['title', 'slug', 'pageType', '_status', 'updatedAt'],
  },
  access: {
    read: ({ req }) => {
      if (isCmsAdmin(req) || hasAppRole(req, ADMIN_ROLES)) return true
      return { _status: { equals: 'published' } }
    },
    create: isCmsOrRole(ADMIN_ROLES),
    update: isCmsOrRole(ADMIN_ROLES),
    delete: isCmsOrRole(ADMIN_ROLES),
  },
  hooks: {
    afterChange: [revalidatePageAfterChange],
    afterDelete: [revalidatePageAfterDelete],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
    {
      name: 'pageType',
      type: 'select',
      required: true,
      defaultValue: 'policy',
      options: [
        { label: 'Policy / Legal', value: 'policy' },
        { label: 'Informational', value: 'informational' },
      ],
      admin: { position: 'sidebar' },
    },
    { name: 'summary', type: 'textarea' },
    { name: 'lastUpdatedLabel', type: 'text', defaultValue: 'April 2026', admin: { position: 'sidebar' } },
    {
      name: 'sections',
      type: 'array',
      fields: [
        { name: 'heading', type: 'text', required: true },
        { name: 'body', type: 'textarea', required: true },
      ],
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
