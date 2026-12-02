import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole, ownOrCmsOrRole } from '@/access/roles'

export const Carts: CollectionConfig = {
  slug: 'carts',
  admin: {
    useAsTitle: 'sessionId',
    group: 'Commerce',
    defaultColumns: ['sessionId', 'user', 'couponCode', 'status', 'updatedAt'],
  },
  access: {
    read: ownOrCmsOrRole('user', ADMIN_ROLES),
    create: isCmsOrRole(ADMIN_ROLES),
    update: ownOrCmsOrRole('user', ADMIN_ROLES),
    delete: ownOrCmsOrRole('user', ADMIN_ROLES),
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'sessionId',
      type: 'text',
      required: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'currency',
      type: 'text',
      defaultValue: 'INR',
      admin: { position: 'sidebar' },
    },
    {
      name: 'couponCode',
      type: 'text',
      admin: { position: 'sidebar' },
    },
    {
      name: 'recoveryEmail',
      type: 'email',
      admin: { position: 'sidebar' },
    },
    {
      name: 'recoveryPhone',
      type: 'text',
      admin: { position: 'sidebar' },
    },
    {
      name: 'abandonedEmail1SentAt',
      type: 'date',
      admin: { position: 'sidebar' },
    },
    {
      name: 'abandonedEmail2SentAt',
      type: 'date',
      admin: { position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Converted', value: 'converted' },
        { label: 'Abandoned', value: 'abandoned' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: 'product', type: 'relationship', relationTo: 'products', required: true },
        { name: 'variant', type: 'relationship', relationTo: 'product-variants', required: true },
        { name: 'quantity', type: 'number', required: true, min: 1 },
        { name: 'unitPriceSnapshot', type: 'number', min: 0 },
      ],
    },
  ],
  timestamps: true,
}
