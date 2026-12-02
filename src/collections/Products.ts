import type { CollectionConfig } from 'payload'
import { ALL_STAFF_ROLES, CATALOG_ROLES, hasAppRole, isCmsAdmin, isCmsOrRole } from '@/access/roles'
import {
  revalidateProductAfterChange,
  revalidateProductAfterDelete,
} from '@/hooks/revalidate'

export const Products: CollectionConfig = {
  slug: 'products',
  admin: {
    useAsTitle: 'title',
    group: 'Catalog',
    defaultColumns: ['title', 'category', 'basePrice', 'totalStock', 'status', 'updatedAt'],
  },
  access: {
    read: ({ req }) => {
      if (isCmsAdmin(req) || hasAppRole(req, ALL_STAFF_ROLES)) return true
      return { status: { equals: 'active' } }
    },
    create: isCmsOrRole(CATALOG_ROLES),
    update: isCmsOrRole(CATALOG_ROLES),
    delete: isCmsOrRole(['super_admin', 'admin']),
  },
  hooks: {
    afterChange: [revalidateProductAfterChange],
    afterDelete: [revalidateProductAfterDelete],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Active', value: 'active' },
        { label: 'Archived', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
      required: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'brand',
      type: 'relationship',
      relationTo: 'brands',
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'collections',
      type: 'relationship',
      relationTo: 'collections',
      hasMany: true,
      admin: { position: 'sidebar' },
    },
    { name: 'shortDescription', type: 'textarea', required: true },
    { name: 'description', type: 'textarea', required: true },
    {
      type: 'row',
      fields: [
        {
          name: 'basePrice',
          type: 'number',
          min: 0,
          defaultValue: 0,
          index: true,
          label: 'Starting Price (INR)',
          admin: { width: '33%', description: 'Auto-synced from lowest active variant' },
        },
        {
          name: 'compareAtPrice',
          type: 'number',
          min: 0,
          label: 'Compare-at MRP (INR)',
          admin: { width: '33%' },
        },
        {
          name: 'totalStock',
          type: 'number',
          min: 0,
          defaultValue: 0,
          index: true,
          label: 'Available Stock',
          admin: { width: '34%', description: 'Auto-synced from active variants' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'hsnCode',
          type: 'text',
          required: true,
          defaultValue: '8518',
          label: 'HSN / SAC Code',
          admin: { width: '33%' },
        },
        {
          name: 'gstRate',
          type: 'select',
          required: true,
          defaultValue: '18',
          label: 'GST Slab (%)',
          options: [
            { label: '0% Exempt', value: '0' },
            { label: '5% GST', value: '5' },
            { label: '12% GST', value: '12' },
            { label: '18% GST', value: '18' },
            { label: '28% GST', value: '28' },
          ],
          admin: { width: '33%' },
        },
        {
          name: 'returnWindowDays',
          type: 'number',
          min: 0,
          defaultValue: 14,
          label: 'Return Window (Days)',
          admin: { width: '34%' },
        },
      ],
    },
    {
      name: 'warranty',
      type: 'text',
      defaultValue: '1 Year NexaStore India Warranty',
    },
    {
      name: 'productTags',
      type: 'array',
      label: 'Search & Merchandising Tags',
      fields: [{ name: 'tag', type: 'text', required: true }],
    },
    {
      name: 'images',
      type: 'array',
      label: 'Product Gallery',
      fields: [
        { name: 'image', type: 'upload', relationTo: 'media', required: true },
        { name: 'alt', type: 'text' },
        { name: 'variantSku', type: 'text' },
        { name: 'isPrimary', type: 'checkbox', defaultValue: false },
      ],
    },
    {
      name: 'specs',
      type: 'array',
      label: 'Technical Specifications',
      fields: [
        { name: 'label', type: 'text', required: true },
        { name: 'value', type: 'text', required: true },
      ],
    },
    {
      name: 'isFeatured',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'isNewArrival',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'isBestSeller',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'codEligible',
      type: 'checkbox',
      defaultValue: true,
      label: 'COD Eligible',
      admin: { position: 'sidebar' },
    },
    {
      name: 'averageRating',
      type: 'number',
      min: 0,
      max: 5,
      defaultValue: 0,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'reviewCount',
      type: 'number',
      min: 0,
      defaultValue: 0,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'legalMetrology',
      type: 'group',
      label: 'Legal Metrology & Manufacturer Declaration',
      fields: [
        { name: 'countryOfOrigin', type: 'text', defaultValue: 'India' },
        { name: 'manufacturerName', type: 'text', defaultValue: 'NexaStore Retail Pvt. Ltd.' },
        {
          name: 'manufacturerAddress',
          type: 'text',
          defaultValue: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
        },
        { name: 'netQuantity', type: 'text', defaultValue: '1 Unit' },
        {
          name: 'customerCare',
          type: 'text',
          defaultValue: 'concierge@nexastore.in · +91 80 4120 8890',
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'SEO Metadata',
      admin: { initCollapsed: true },
      fields: [
        { name: 'seoTitle', type: 'text' },
        { name: 'seoDescription', type: 'textarea' },
        { name: 'ogImage', type: 'upload', relationTo: 'media' },
      ],
    },
  ],
  timestamps: true,
}
