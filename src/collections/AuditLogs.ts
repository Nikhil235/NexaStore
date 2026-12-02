import type { CollectionConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole } from '@/access/roles'

export const AuditLogs: CollectionConfig = {
  slug: 'audit-logs',
  admin: {
    useAsTitle: 'action',
    group: 'System & Logs',
    defaultColumns: ['action', 'actorEmail', 'actorRole', 'entityType', 'entityId', 'createdAt'],
  },
  access: {
    read: isCmsOrRole(ADMIN_ROLES),
    create: isCmsOrRole(ADMIN_ROLES),
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'actor', type: 'relationship', relationTo: 'users' },
    { name: 'actorEmail', type: 'text', required: true, index: true },
    { name: 'actorRole', type: 'text', required: true },
    { name: 'action', type: 'text', required: true, index: true },
    { name: 'entityType', type: 'text', required: true, index: true },
    { name: 'entityId', type: 'text', required: true },
    { name: 'summary', type: 'text' },
    { name: 'before', type: 'json' },
    { name: 'after', type: 'json' },
  ],
  timestamps: true,
}
