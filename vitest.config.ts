import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@payload-config': path.resolve(import.meta.dirname, 'src/payload.config.ts'),
      'server-only': path.resolve(import.meta.dirname, 'src/test/mocks/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: [
      'src/**/*.test.ts',
      'tests/unit/**/*.test.ts',
      'tests/api/**/*.test.ts',
      'tests/payment/**/*.test.ts',
    ],
  },
})
