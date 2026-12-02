import type { CollectionConfig } from 'payload'
import { CATALOG_ROLES, isCmsOrRole } from '@/access/roles'

export const InventoryMovements: CollectionConfig = {
  slug: 'inventory-movements',
  admin: {
    useAsTitle: 'reason',
    group: 'Commerce',
    defaultColumns: ['variant', 'changeQuantity', 'previousStock', 'newStock', 'reason', 'referenceId', 'createdAt'],
  },
  access: {
    read: isCmsOrRole(CATALOG_ROLES),
    create: isCmsOrRole(CATALOG_ROLES),
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'variant', type: 'relationship', relationTo: 'product-variants', required: true, index: true },
    { name: 'product', type: 'relationship', relationTo: 'products', index: true },
    { name: 'changeQuantity', type: 'number', required: true },
    { name: 'previousStock', type: 'number', required: true },
    { name: 'newStock', type: 'number', required: true },
    {
      name: 'reason',
      type: 'select',
      required: true,
      options: [
        { label: 'Initial Seed', value: 'initial_seed' },
        { label: 'Manual Adjustment', value: 'manual_adjustment' },
        { label: 'Checkout Reservation', value: 'checkout_reservation' },
        { label: 'Reservation Release', value: 'reservation_release' },
        { label: 'Order Paid', value: 'order_paid' },
        { label: 'Order Cancelled', value: 'order_cancelled' },
        { label: 'Refund Restock', value: 'refund_restock' },
      ],
    },
    { name: 'referenceId', type: 'text', index: true },
    { name: 'note', type: 'text' },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
  timestamps: true,
}
