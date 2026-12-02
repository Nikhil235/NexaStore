import type { CollectionConfig } from 'payload'
import {
  ALL_STAFF_ROLES,
  CATALOG_ROLES,
  hasAppRole,
  isCmsAdmin,
  isCmsOrRole,
  isCmsOrRoleField,
} from '@/access/roles'
import {
  syncProductAfterVariantChange,
  syncProductAfterVariantDelete,
} from '@/hooks/sync-product-metrics'

export const ProductVariants: CollectionConfig = {
  slug: 'product-variants',
  admin: {
    useAsTitle: 'title',
    group: 'Catalog',
    defaultColumns: ['title', 'sku', 'product', 'price', 'stock', 'reservedStock', 'isActive'],
  },
  access: {
    read: ({ req }) => {
      if (isCmsAdmin(req) || hasAppRole(req, ALL_STAFF_ROLES)) return true
      return { isActive: { equals: true } }
    },
    create: isCmsOrRole(CATALOG_ROLES),
    update: isCmsOrRole(CATALOG_ROLES),
    delete: isCmsOrRole(['super_admin', 'admin']),
  },
  hooks: {
    afterChange: [syncProductAfterVariantChange],
    afterDelete: [syncProductAfterVariantDelete],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'product',
      type: 'relationship',
      relationTo: 'products',
      required: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'sku',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      type: 'row',
      fields: [
        { name: 'optionColor', type: 'text', label: 'Finish / Color', admin: { width: '34%' } },
        { name: 'colorHex', type: 'text', label: 'Swatch Hex', admin: { width: '33%' } },
        {
          name: 'optionEdition',
          type: 'text',
          label: 'Size / Capacity / Edition',
          admin: { width: '33%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'price', type: 'number', required: true, min: 0, label: 'Price (INR)', admin: { width: '34%' } },
        { name: 'compareAtPrice', type: 'number', min: 0, label: 'Compare-at MRP (INR)', admin: { width: '33%' } },
        {
          name: 'costPrice',
          type: 'number',
          min: 0,
          label: 'Cost Price (INR)',
          access: {
            read: isCmsOrRoleField(CATALOG_ROLES),
            update: isCmsOrRoleField(CATALOG_ROLES),
          },
          admin: { width: '33%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'stock', type: 'number', required: true, min: 0, defaultValue: 0, index: true, admin: { width: '34%' } },
        { name: 'reservedStock', type: 'number', min: 0, defaultValue: 0, admin: { width: '33%' } },
        { name: 'lowStockThreshold', type: 'number', min: 0, defaultValue: 5, admin: { width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'weightGrams', type: 'number', min: 0, defaultValue: 350, admin: { width: '50%' } },
        { name: 'barcode', type: 'text', admin: { width: '50%' } },
      ],
    },
    { name: 'image', type: 'upload', relationTo: 'media' },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
      admin: { position: 'sidebar' },
    },
  ],
  timestamps: true,
}
