import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'researchpal-notices',
      apply: 'build',
      generateBundle() {
        const files = [
          'LICENSE', 'NOTICE', 'docs/THIRD_PARTY.md', 'docs/DEPENDENCIES.md',
          'docs/licenses/ONNX-ThirdPartyNotices.txt', 'docs/licenses/PDFjs-Notices.txt', 'docs/licenses/Package-notices.txt',
        ]
        for (const fileName of files) {
          let source = readFileSync(new URL(fileName, import.meta.url), 'utf8')
          // Vite publishes the contents of public/ at the build root.
          if (fileName === 'docs/THIRD_PARTY.md') source = source.replaceAll('../public/ocr/', '../ocr/')
          this.emitFile({ type: 'asset', fileName, source })
        }
      },
    },
  ],
  // Discover the worker dependency before a reader opens a local PDF. A late
  // re-optimization in development would reload the tab during the first scan.
  optimizeDeps: { include: ['onnxruntime-web/wasm'] },
  server: { watch: { ignored: ['**/coverage/**', '**/test-results/**', '**/tmp/**', '**/output/**'] } },
  build: { target: 'es2023' },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/ocr/model.ts', 'server/api.ts', 'server/providers.ts', 'src/shared/*.ts',
        'src/reader/{annotations,annotatedPdf,storage,library,notebook,guides,readingLines,search,speech,aiGuide}.ts'],
      thresholds: { statements: 80, lines: 80, functions: 80, branches: 80 },
      reporter: ['text', 'html'],
    },
  },
})
