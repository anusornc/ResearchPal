import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2023' },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['server/api.ts', 'server/providers.ts', 'src/shared/*.ts', 'src/reader/annotations.ts', 'src/reader/storage.ts'],
      thresholds: { statements: 80, lines: 80, functions: 80, branches: 80 },
      reporter: ['text', 'html'],
    },
  },
})
