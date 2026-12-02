import type { GlobalConfig } from 'payload'
import { ADMIN_ROLES, isCmsOrRole } from '@/access/roles'
import { revalidateHomeContentAfterChange } from '@/hooks/revalidate'

export const HomeContent: GlobalConfig = {
  slug: 'home-content',
  admin: {
    group: 'Storefront',
  },
  access: {
    read: () => true,
    update: isCmsOrRole(ADMIN_ROLES),
  },
  hooks: {
    afterChange: [revalidateHomeContentAfterChange],
  },
  fields: [
    {
      name: 'announcementBarText',
      type: 'text',
      defaultValue: 'Complimentary insured shipping across India on orders over ₹2,999 · Instant GST Tax Invoices · COD available up to ₹25,000',
    },
    { name: 'heroEyebrow', type: 'text', defaultValue: 'AUTUMN / WINTER 2026 EDITION' },
    { name: 'heroHeadline', type: 'text', defaultValue: 'Objects engineered for calm focus.' },
    {
      name: 'heroSubheadline',
      type: 'textarea',
      defaultValue: 'Architectural audio, precision desk instruments, and travel-ready power designed for India’s modern creators. Delivered pan-India with GST invoicing and 14-day effortless returns.',
    },
    {
      type: 'row',
      fields: [
        { name: 'heroCtaLabel', type: 'text', defaultValue: 'Explore Collection', admin: { width: '25%' } },
        { name: 'heroCtaHref', type: 'text', defaultValue: '/products', admin: { width: '25%' } },
        { name: 'heroSecondaryCtaLabel', type: 'text', defaultValue: 'Flagship Audio', admin: { width: '25%' } },
        { name: 'heroSecondaryCtaHref', type: 'text', defaultValue: '/categories/audio-acoustics', admin: { width: '25%' } },
      ],
    },
    { name: 'heroImage', type: 'upload', relationTo: 'media' },
    { name: 'promoEyebrow', type: 'text', defaultValue: 'LIMITED STUDIO OFFER' },
    { name: 'promoTitle', type: 'text', defaultValue: 'Elevate your desk ritual — save 10% on orders above ₹2,999.' },
    {
      name: 'promoBody',
      type: 'textarea',
      defaultValue: 'Apply code NEXA10 at checkout for instant savings up to ₹2,500, plus complimentary Delhivery Air dispatch on qualifying orders.',
    },
    { name: 'promoCodeHighlight', type: 'text', defaultValue: 'NEXA10' },
    { name: 'promoCtaLabel', type: 'text', defaultValue: 'Shop Desk & Workspace', admin: { width: '50%' } },
    { name: 'promoCtaHref', type: 'text', defaultValue: '/categories/desk-workspace', admin: { width: '50%' } },
    { name: 'promoImage', type: 'upload', relationTo: 'media' },
    {
      name: 'testimonials',
      type: 'array',
      fields: [
        { name: 'quote', type: 'textarea', required: true },
        { name: 'author', type: 'text', required: true },
        { name: 'city', type: 'text', required: true },
        { name: 'role', type: 'text' },
        { name: 'verifiedProduct', type: 'text' },
      ],
    },
    {
      name: 'faqs',
      type: 'array',
      fields: [
        {
          name: 'category',
          type: 'select',
          required: true,
          defaultValue: 'Orders & Delivery',
          options: [
            { label: 'Orders & Delivery', value: 'Orders & Delivery' },
            { label: 'Payments & GST', value: 'Payments & GST' },
            { label: 'Returns & Warranty', value: 'Returns & Warranty' },
            { label: 'Cash on Delivery (COD)', value: 'Cash on Delivery (COD)' },
          ],
        },
        { name: 'question', type: 'text', required: true },
        { name: 'answer', type: 'textarea', required: true },
      ],
    },
  ],
}
