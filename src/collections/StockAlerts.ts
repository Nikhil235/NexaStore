import type { CollectionConfig } from 'payload'
import { SUPPORT_ROLES, isCmsOrRole } from '@/access/roles'

export const StockAlerts: CollectionConfig = {
  slug: 'stock-alerts',
  admin: {
    useAsTitle: 'email',
    group: 'Customers & Engagement',
    defaultColumns: ['email', 'product', 'variantSku', 'status', 'notifiedAt', 'createdAt'],
  },
  access: {
    read: isCmsOrRole(SUPPORT_ROLES),
    create: isCmsOrRole(SUPPORT_ROLES),
    update: isCmsOrRole(SUPPORT_ROLES),
    delete: isCmsOrRole(SUPPORT_ROLES),
  },
  fields: [
    { name: 'email', type: 'email', required: true, index: true },
    { name: 'phone', type: 'text' },
    { name: 'product', type: 'relationship', relationTo: 'products', required: true, index: true },
    { name: 'variant', type: 'relationship', relationTo: 'product-variants', index: true },
    { name: 'variantSku', type: 'text' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Pending Restock', value: 'pending' },
        { label: 'Notified', value: 'notified' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'notifiedAt',
      type: 'date',
      admin: { position: 'sidebar' },
    },
  ],
  timestamps: true,
}
