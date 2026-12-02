'use client'

import React from 'react'
import { usePathname } from 'next/navigation'

export function HideOnDashboard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  if (pathname?.startsWith('/dashboard') || pathname === '/checkout') {
    return null
  }
  return <>{children}</>
}
