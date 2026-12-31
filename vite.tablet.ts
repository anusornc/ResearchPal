import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config.ts'

const policy = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self' data: blob:",
  "object-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ')

export default mergeConfig(base, defineConfig({
  build: {
    outDir: 'dist-tablet',
    // WKWebView's custom scheme needs a JavaScript MIME type for module workers.
    rolldownOptions: { output: {
      assetFileNames: asset => asset.names.some(name => name.endsWith('.mjs'))
        ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
    } },
  },
  resolve: {
    alias: [
      { find: /^pdfjs-dist$/, replacement: resolve('node_modules/pdfjs-dist/legacy/build/pdf.mjs') },
      { find: 'pdfjs-dist/build', replacement: resolve('node_modules/pdfjs-dist/legacy/build') },
    ],
  },
  plugins: [{
    name: 'tablet-assets',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}">`)
    },
    writeBundle() {
      for (const folder of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
        cpSync('node_modules/pdfjs-dist/' + folder, 'dist-tablet/pdf-assets/' + folder, { recursive: true })
      }
    },
  }],
}))
