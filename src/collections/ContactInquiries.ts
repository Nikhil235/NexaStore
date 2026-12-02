import type { CollectionConfig } from 'payload'
import { SUPPORT_ROLES, isCmsOrRole, isCmsOrRoleField } from '@/access/roles'

export const ContactInquiries: CollectionConfig = {
  slug: 'contact-inquiries',
  admin: {
    useAsTitle: 'subject',
    group: 'Customers & Engagement',
    defaultColumns: ['subject', 'name', 'email', 'orderNumber', 'status', 'createdAt'],
  },
  access: {
    read: isCmsOrRole(SUPPORT_ROLES),
    create: () => true,
    update: isCmsOrRole(SUPPORT_ROLES),
    delete: isCmsOrRole(['super_admin', 'admin']),
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'email', type: 'email', required: true },
    { name: 'phone', type: 'text' },
    { name: 'subject', type: 'text', required: true },
    { name: 'orderNumber', type: 'text' },
    { name: 'message', type: 'textarea', required: true },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'open',
      options: [
        { label: 'Open', value: 'open' },
        { label: 'In Progress', value: 'in_progress' },
        { label: 'Resolved', value: 'resolved' },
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
