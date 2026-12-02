import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole } from '@/access/roles'

export const GiftCards: CollectionConfig = {
  slug: 'gift-cards',
  admin: {
    useAsTitle: 'code',
    group: 'Commerce',
    defaultColumns: ['code', 'currentBalance', 'initialBalance', 'recipientEmail', 'isActive', 'expiresAt'],
  },
  access: {
    read: isCmsOrRole(ADMIN_ROLES),
    create: isCmsOrRole(ADMIN_ROLES),
    update: isCmsOrRole(ADMIN_ROLES),
    delete: isCmsOrRole(ADMIN_ROLES),
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data?.code && typeof data.code === 'string') {
          data.code = data.code.trim().toUpperCase()
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'code', type: 'text', required: true, unique: true, index: true },
    {
      type: 'row',
      fields: [
        { name: 'initialBalance', type: 'number', required: true, min: 100, admin: { width: '50%' } },
        { name: 'currentBalance', type: 'number', required: true, min: 0, admin: { width: '50%' } },
      ],
    },
    { name: 'recipientEmail', type: 'email' },
    { name: 'recipientName', type: 'text' },
    { name: 'senderName', type: 'text' },
    { name: 'message', type: 'textarea' },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'expiresAt',
      type: 'date',
      admin: { position: 'sidebar' },
    },
  ],
  timestamps: true,
}
