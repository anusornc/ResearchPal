import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { watch: { ignored: ['**/coverage/**', '**/test-results/**', '**/tmp/**', '**/output/**'] } },
  build: { target: 'es2023' },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['server/api.ts', 'server/providers.ts', 'src/shared/*.ts',
        'src/reader/{annotations,annotatedPdf,storage,library,notebook,guides,readingLines}.ts'],
      thresholds: { statements: 80, lines: 80, functions: 80, branches: 80 },
      reporter: ['text', 'html'],
    },
  },
})
