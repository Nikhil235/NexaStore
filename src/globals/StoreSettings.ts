import type { GlobalConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole } from '@/access/roles'
import { revalidateStoreSettingsAfterChange } from '@/hooks/revalidate'

export const StoreSettings: GlobalConfig = {
  slug: 'store-settings',
  admin: {
    group: 'Storefront',
  },
  access: {
    read: () => true,
    update: isCmsOrRole(ADMIN_ROLES),
  },
  hooks: {
    afterChange: [revalidateStoreSettingsAfterChange],
  },
  fields: [
    { name: 'storeName', type: 'text', required: true, defaultValue: 'NexaStore' },
    { name: 'tagline', type: 'text', defaultValue: 'Precision Tech & Modern Essentials, Curated for India.' },
    {
      type: 'row',
      fields: [
        { name: 'supportEmail', type: 'email', defaultValue: 'concierge@nexastore.in', admin: { width: '50%' } },
        { name: 'supportPhone', type: 'text', defaultValue: '+91 80 4120 8890', admin: { width: '50%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'warehouseCity', type: 'text', defaultValue: 'Bengaluru', admin: { width: '33%' } },
        { name: 'warehouseState', type: 'text', defaultValue: 'Karnataka', admin: { width: '33%' } },
        { name: 'storeGstin', type: 'text', defaultValue: '29AABCN4821K1Z5', label: 'Store GSTIN', admin: { width: '34%' } },
      ],
    },
    { name: 'warehouseAddress', type: 'text', defaultValue: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038' },
    {
      type: 'row',
      fields: [
        { name: 'currency', type: 'text', defaultValue: 'INR', admin: { width: '33%' } },
        { name: 'currencySymbol', type: 'text', defaultValue: '₹', admin: { width: '33%' } },
        { name: 'defaultGstRate', type: 'number', defaultValue: 18, min: 0, max: 28, admin: { width: '34%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'freeShippingThreshold', type: 'number', defaultValue: 2999, min: 0, admin: { width: '33%' } },
        { name: 'standardShippingFee', type: 'number', defaultValue: 149, min: 0, admin: { width: '33%' } },
        { name: 'expressShippingFee', type: 'number', defaultValue: 349, min: 0, admin: { width: '34%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'standardEtaDays', type: 'text', defaultValue: '4–6 business days', admin: { width: '50%' } },
        { name: 'expressEtaDays', type: 'text', defaultValue: '1–2 business days', admin: { width: '50%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'codEnabled', type: 'checkbox', defaultValue: true, admin: { width: '25%' } },
        { name: 'codFee', type: 'number', defaultValue: 79, min: 0, admin: { width: '25%' } },
        { name: 'codMinOrder', type: 'number', defaultValue: 499, min: 0, admin: { width: '25%' } },
        { name: 'codMaxOrder', type: 'number', defaultValue: 25000, min: 0, admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'reservationTtlMinutes', type: 'number', defaultValue: 15, min: 5, max: 120, admin: { width: '34%' } },
        { name: 'allowGuestCheckout', type: 'checkbox', defaultValue: true, admin: { width: '33%' } },
        { name: 'restoreInventoryOnRefund', type: 'checkbox', defaultValue: true, admin: { width: '33%' } },
      ],
    },
  ],
}
