import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, CATALOG_ROLES, isCmsOrRole } from '@/access/roles'

export const StockReservations: CollectionConfig = {
  slug: 'stock-reservations',
  admin: {
    useAsTitle: 'reservationKey',
    group: 'Commerce',
    defaultColumns: ['reservationKey', 'variant', 'quantity', 'status', 'expiresAt'],
  },
  access: {
    read: isCmsOrRole(CATALOG_ROLES),
    create: isCmsOrRole(ADMIN_ROLES),
    update: isCmsOrRole(CATALOG_ROLES),
    delete: isCmsOrRole(ADMIN_ROLES),
  },
  fields: [
    { name: 'reservationKey', type: 'text', required: true, unique: true, index: true },
    { name: 'variant', type: 'relationship', relationTo: 'product-variants', required: true, index: true },
    { name: 'cart', type: 'relationship', relationTo: 'carts' },
    { name: 'order', type: 'relationship', relationTo: 'orders', index: true },
    { name: 'quantity', type: 'number', required: true, min: 1 },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Committed', value: 'committed' },
        { label: 'Released', value: 'released' },
        { label: 'Expired', value: 'expired' },
      ],
    },
    { name: 'expiresAt', type: 'date', required: true, index: true },
  ],
  timestamps: true,
}
