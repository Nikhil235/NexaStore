import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSrc(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

describe('Mobile & multi-device responsive contracts', () => {
  it('exports responsive viewport config with viewportFit cover and overflow-x-clip in root layout', () => {
    const layout = readSrc('src/app/(frontend)/layout.tsx')
    expect(layout).toMatch(/export\s+const\s+viewport:\s*Viewport/)
    expect(layout).toContain("width: \"device-width\"")
    expect(layout).toContain("viewportFit: \"cover\"")
    expect(layout).toContain('overflow-x-clip')
    expect(layout).toContain('min-h-dvh')
  })

  it('configures global overflow-x: clip and 16px mobile input font-size rule in styles.css', () => {
    const css = readSrc('src/app/(frontend)/styles.css')
    expect(css).toContain('overflow-x: clip;')
    expect(css).not.toMatch(/html\s*\{[^}]*overflow-x:\s*hidden/)
    expect(css).toContain('touch-action: manipulation;')
    expect(css).toMatch(/@media\s*\(max-width:\s*639px\)/)
    expect(css).toContain('font-size: 16px;')
  })

  it('keeps header compact on mobile and exposes theme toggle & wishlist inside mobile drawer', () => {
    const header = readSrc('src/components/layout/site-header.tsx')
    expect(header).toContain('hidden h-9 w-9')
    expect(header).toContain('Saved Wishlist')
    expect(header).toContain("theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'")
    expect(header).toContain('max-h-[calc(100dvh-3.5rem)] overflow-y-auto')
  })

  it('wraps footer payment badges and offsets DPDP consent banner above PDP mobile buy bar', () => {
    const footer = readSrc('src/components/layout/site-footer.tsx')
    expect(footer).toContain('grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3')
    expect(footer).toContain('flex-wrap items-center justify-center')

    const consent = readSrc('src/components/layout/analytics-and-consent.tsx')
    expect(consent).toContain('bottom-20 lg:bottom-4')
    expect(consent).toContain('flex-wrap items-center gap-2')
  })

  it('renders mobile stacked cards for PDP comparison/specs and GST invoice items plus safe-area padding', () => {
    const pdp = readSrc('src/components/storefront/product-detail-client.tsx')
    expect(pdp).toContain('space-y-3 sm:hidden')
    expect(pdp).toContain('hidden overflow-x-auto sm:block')
    expect(pdp).toContain('env(safe-area-inset-bottom)')
    expect(pdp).toContain('grid-cols-1 gap-1 px-4 py-3 text-xs sm:grid-cols-3')

    const invoice = readSrc('src/components/storefront/gst-invoice-view.tsx')
    expect(invoice).toContain('space-y-3 sm:hidden print:hidden')
    expect(invoice).toContain('hidden overflow-x-auto sm:block print:block')
  })
})
