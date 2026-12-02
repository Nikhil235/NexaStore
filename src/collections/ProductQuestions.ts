import type { CollectionConfig } from 'payload'
import {
  SUPPORT_ROLES,
  hasAppRole,
  isCmsAdmin,
  isCmsOrRole,
  isCmsOrRoleField,
} from '@/access/roles'

export const ProductQuestions: CollectionConfig = {
  slug: 'product-questions',
  admin: {
    useAsTitle: 'question',
    group: 'Customers & Engagement',
    defaultColumns: ['question', 'product', 'authorName', 'status', 'createdAt'],
  },
  access: {
    read: ({ req }) => {
      if (isCmsAdmin(req) || hasAppRole(req, SUPPORT_ROLES)) return true
      return { status: { equals: 'published' } }
    },
    create: isCmsOrRole(SUPPORT_ROLES),
    update: isCmsOrRole(SUPPORT_ROLES),
    delete: isCmsOrRole(SUPPORT_ROLES),
  },
  fields: [
    { name: 'product', type: 'relationship', relationTo: 'products', required: true, index: true },
    { name: 'user', type: 'relationship', relationTo: 'users' },
    { name: 'authorName', type: 'text', required: true },
    { name: 'authorEmail', type: 'email' },
    { name: 'question', type: 'textarea', required: true },
    { name: 'answer', type: 'textarea' },
    { name: 'answeredBy', type: 'text' },
    { name: 'answeredAt', type: 'date' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Pending Answer', value: 'pending' },
        { label: 'Published', value: 'published' },
        { label: 'Rejected', value: 'rejected' },
      ],
      access: {
        create: isCmsOrRoleField(SUPPORT_ROLES),
        update: isCmsOrRoleField(SUPPORT_ROLES),
      },
      admin: { position: 'sidebar' },
    },
  ],
  timestamps: true,
}
