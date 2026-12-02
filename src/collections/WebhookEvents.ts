import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole } from '@/access/roles'

export const WebhookEvents: CollectionConfig = {
  slug: 'webhook-events',
  admin: {
    useAsTitle: 'eventId',
    group: 'System & Logs',
    defaultColumns: ['eventId', 'provider', 'type', 'status', 'processedAt'],
  },
  access: {
    read: isCmsOrRole(ADMIN_ROLES),
    create: isCmsOrRole(ADMIN_ROLES),
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'provider',
      type: 'select',
      required: true,
      options: [
        { label: 'NexaPay Test Gateway', value: 'demo_gateway' },
        { label: 'Razorpay', value: 'razorpay' },
        { label: 'Stripe', value: 'stripe' },
        { label: 'Shipping Courier Webhook', value: 'shipping' },
      ],
    },
    { name: 'eventId', type: 'text', required: true, unique: true, index: true },
    { name: 'type', type: 'text', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'received',
      options: [
        { label: 'Received', value: 'received' },
        { label: 'Processed', value: 'processed' },
        { label: 'Failed', value: 'failed' },
        { label: 'Ignored', value: 'ignored' },
      ],
    },
    { name: 'payload', type: 'json' },
    { name: 'errorMessage', type: 'text' },
    { name: 'processedAt', type: 'date' },
  ],
  timestamps: true,
}
