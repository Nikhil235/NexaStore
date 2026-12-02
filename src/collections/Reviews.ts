import type { CollectionConfig, Where } from 'payload'
import {
  SUPPORT_ROLES,
  getAppUser,
  hasAppRole,
  isActiveAppUser,
  isCmsAdmin,
  isCmsOrRole,
  isCmsOrRoleField,
} from '@/access/roles'
import {
  syncProductAfterReviewChange,
  syncProductAfterReviewDelete,
} from '@/hooks/sync-product-metrics'

export const Reviews: CollectionConfig = {
  slug: 'reviews',
  admin: {
    useAsTitle: 'title',
    group: 'Customers & Engagement',
    defaultColumns: ['title', 'product', 'authorName', 'rating', 'isVerifiedPurchase', 'status', 'createdAt'],
  },
  access: {
    read: ({ req }) => {
      if (isCmsAdmin(req) || hasAppRole(req, SUPPORT_ROLES)) return true
      const user = getAppUser(req)
      if (user && user.status !== 'blocked') {
        const query: Where = {
          or: [
            { status: { equals: 'approved' } },
            { user: { equals: user.id } },
          ],
        }
        return query
      }
      return { status: { equals: 'approved' } }
    },
    create: ({ req }) => isCmsAdmin(req) || isActiveAppUser(req),
    update: isCmsOrRole(SUPPORT_ROLES),
    delete: isCmsOrRole(SUPPORT_ROLES),
  },
  hooks: {
    beforeChange: [
      ({ data, req, operation }) => {
        if (operation === 'create' && !isCmsAdmin(req) && !hasAppRole(req, SUPPORT_ROLES)) {
          const appUser = getAppUser(req)
          if (appUser) {
            data.user = appUser.id
          }
          data.status = 'pending'
        }
        return data
      },
    ],
    afterChange: [syncProductAfterReviewChange],
    afterDelete: [syncProductAfterReviewDelete],
  },
  fields: [
    { name: 'product', type: 'relationship', relationTo: 'products', required: true, index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'authorName', type: 'text', required: true },
    { name: 'rating', type: 'number', required: true, min: 1, max: 5 },
    { name: 'title', type: 'text', required: true },
    { name: 'body', type: 'textarea', required: true },
    {
      name: 'helpfulCount',
      type: 'number',
      min: 0,
      defaultValue: 0,
    },
    {
      name: 'photoUrls',
      type: 'array',
      fields: [{ name: 'url', type: 'text', required: true }],
    },
    {
      name: 'isVerifiedPurchase',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: isCmsOrRoleField(SUPPORT_ROLES),
        update: isCmsOrRoleField(SUPPORT_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Pending Moderation', value: 'pending' },
        { label: 'Approved', value: 'approved' },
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
