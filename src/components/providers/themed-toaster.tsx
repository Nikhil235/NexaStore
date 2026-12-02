'use client'

import { Toaster } from 'sonner'
import { useStorefront } from '@/components/providers/storefront-provider'

export function ThemedToaster() {
  const { theme } = useStorefront()
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      richColors
      offset={24}
      mobileOffset={16}
    />
  )
}
