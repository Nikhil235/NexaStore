import React from 'react'
import type { Metadata } from 'next'
import { getCachedStoreSettings } from '@/lib/commerce/cache'
import { requireDashboardStaff, serializeStaffUser } from '@/lib/dashboard-auth'
import { DashboardShell } from '@/components/dashboard/dashboard-shell'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Store Operations Dashboard',
  robots: { index: false, follow: false },
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await requireDashboardStaff('/dashboard')
  const settings = await getCachedStoreSettings()

  return (
    <DashboardShell storeName={settings.storeName} staff={serializeStaffUser(user)}>
      {children}
    </DashboardShell>
  )
}
