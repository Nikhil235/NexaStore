import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, SUPPORT_ROLES, isCmsOrRole } from '@/access/roles'

export const NewsletterSubscribers: CollectionConfig = {
  slug: 'newsletter-subscribers',
  admin: {
    useAsTitle: 'email',
    group: 'Customers & Engagement',
    defaultColumns: ['email', 'source', 'isSubscribed', 'createdAt'],
  },
  access: {
    read: isCmsOrRole(SUPPORT_ROLES),
    create: () => true,
    update: isCmsOrRole(ADMIN_ROLES),
    delete: isCmsOrRole(ADMIN_ROLES),
  },
  fields: [
    { name: 'email', type: 'email', required: true, unique: true, index: true },
    { name: 'source', type: 'text', defaultValue: 'homepage' },
    { name: 'isSubscribed', type: 'checkbox', defaultValue: true },
  ],
  timestamps: true,
}
