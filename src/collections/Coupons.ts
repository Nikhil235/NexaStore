import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole } from '@/access/roles'

export const Coupons: CollectionConfig = {
  slug: 'coupons',
  admin: {
    useAsTitle: 'code',
    group: 'Commerce',
    defaultColumns: ['code', 'type', 'value', 'usedCount', 'maxUses', 'isActive', 'expiresAt'],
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
    { name: 'description', type: 'text' },
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          type: 'select',
          required: true,
          defaultValue: 'percentage',
          options: [
            { label: 'Percentage (%)', value: 'percentage' },
            { label: 'Fixed Amount (INR)', value: 'fixed' },
          ],
          admin: { width: '33%' },
        },
        { name: 'value', type: 'number', required: true, min: 1, admin: { width: '33%' } },
        {
          name: 'maxDiscountAmount',
          type: 'number',
          min: 0,
          label: 'Max Discount Cap (INR)',
          admin: { width: '34%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'minOrderAmount', type: 'number', min: 0, defaultValue: 0, label: 'Min Order Subtotal (INR)', admin: { width: '33%' } },
        { name: 'maxUses', type: 'number', min: 1, label: 'Max Total Uses', admin: { width: '33%' } },
        { name: 'usedCount', type: 'number', min: 0, defaultValue: 0, admin: { width: '34%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'startsAt', type: 'date', admin: { width: '50%' } },
        { name: 'expiresAt', type: 'date', admin: { width: '50%' } },
      ],
    },
    {
      name: 'applicableCategories',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
    },
    {
      name: 'applicableProducts',
      type: 'relationship',
      relationTo: 'products',
      hasMany: true,
    },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar' },
    },
  ],
  timestamps: true,
}
