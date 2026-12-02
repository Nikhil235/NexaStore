import type { CollectionConfig } from 'payload'
import {
  ADMIN_ROLES,
  CATALOG_ROLES,
  SUPER_ADMIN_ROLES,
  SUPPORT_ROLES,
  isCmsOrRole,
  isCmsOrRoleField,
  selfOrCmsOrRole,
} from '@/access/roles'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: true,
  admin: {
    useAsTitle: 'name',
    group: 'Customers & Engagement',
    defaultColumns: ['name', 'email', 'role', 'status', 'createdAt'],
  },
  access: {
    read: selfOrCmsOrRole([...SUPPORT_ROLES, ...CATALOG_ROLES]),
    create: isCmsOrRole(ADMIN_ROLES),
    update: selfOrCmsOrRole(ADMIN_ROLES),
    delete: isCmsOrRole(SUPER_ADMIN_ROLES),
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'phone', type: 'text', label: 'Phone (+91)' },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'customer',
      saveToJWT: true,
      index: true,
      options: [
        { label: 'Customer', value: 'customer' },
        { label: 'Super Admin', value: 'super_admin' },
        { label: 'Admin', value: 'admin' },
        { label: 'Inventory Manager', value: 'inventory_manager' },
        { label: 'Support Agent', value: 'support_agent' },
      ],
      access: {
        create: isCmsOrRoleField(SUPER_ADMIN_ROLES),
        update: isCmsOrRoleField(SUPER_ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      saveToJWT: true,
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Blocked', value: 'blocked' },
      ],
      access: {
        create: isCmsOrRoleField(ADMIN_ROLES),
        update: isCmsOrRoleField(ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'emailVerified',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: isCmsOrRoleField(ADMIN_ROLES),
        update: isCmsOrRoleField(ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'gstin',
      type: 'text',
      label: 'Business GSTIN (Optional)',
    },
    {
      name: 'storeCreditBalance',
      type: 'number',
      min: 0,
      defaultValue: 0,
      access: {
        create: isCmsOrRoleField(ADMIN_ROLES),
        update: isCmsOrRoleField(ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'referralCode',
      type: 'text',
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'referredBy',
      type: 'text',
      admin: { position: 'sidebar' },
    },
    {
      name: 'rtoCount',
      type: 'number',
      min: 0,
      defaultValue: 0,
      access: {
        create: isCmsOrRoleField(ADMIN_ROLES),
        update: isCmsOrRoleField(ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'totpSecret',
      type: 'text',
      access: {
        read: isCmsOrRoleField(SUPER_ADMIN_ROLES),
        create: isCmsOrRoleField(ADMIN_ROLES),
        update: isCmsOrRoleField(ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'totpEnabled',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: isCmsOrRoleField(ADMIN_ROLES),
        update: isCmsOrRoleField(ADMIN_ROLES),
      },
      admin: { position: 'sidebar' },
    },
    {
      name: 'dataDeletionRequestedAt',
      type: 'date',
      admin: { position: 'sidebar' },
    },
    {
      name: 'addresses',
      type: 'array',
      label: 'Saved Indian Addresses',
      fields: [
        { name: 'label', type: 'text', defaultValue: 'Home' },
        { name: 'fullName', type: 'text', required: true },
        { name: 'phone', type: 'text', required: true },
        { name: 'line1', type: 'text', required: true, label: 'Flat / House / Street' },
        { name: 'line2', type: 'text', label: 'Area / Locality' },
        { name: 'landmark', type: 'text', label: 'Landmark (Optional)' },
        {
          type: 'row',
          fields: [
            { name: 'city', type: 'text', required: true, admin: { width: '34%' } },
            { name: 'state', type: 'text', required: true, admin: { width: '33%' } },
            { name: 'pincode', type: 'text', required: true, admin: { width: '33%' } },
          ],
        },
        { name: 'country', type: 'text', defaultValue: 'India' },
        {
          type: 'row',
          fields: [
            { name: 'isDefaultShipping', type: 'checkbox', defaultValue: false, admin: { width: '50%' } },
            { name: 'isDefaultBilling', type: 'checkbox', defaultValue: false, admin: { width: '50%' } },
          ],
        },
      ],
    },
    {
      name: 'wishlist',
      type: 'relationship',
      relationTo: 'products',
      hasMany: true,
    },
  ],
  timestamps: true,
}
