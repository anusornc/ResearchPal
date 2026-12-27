import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import sirv from 'sirv'
import { handleApi, isLocalHost } from './api.ts'

const development = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? 5173)
if (!development && !existsSync('dist/index.html')) throw new Error('Build the app first with npm run build.')
const pdfAssets = sirv('node_modules/pdfjs-dist', { etag: true, extensions: [] })
const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'" + (development ? " 'unsafe-inline'" : ''),
  "connect-src 'self'" + (development ? ' ws://localhost:* ws://127.0.0.1:*' : ''),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ')

const server = createServer((req, res) => {
  if (!isLocalHost(req.headers.host)) return res.writeHead(403).end()
  res.setHeader('Content-Security-Policy', csp)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.url?.startsWith('/api/')) return void handleApi(req, res)
  if (req.url && /^\/pdf-assets\/(cmaps|standard_fonts|iccs|wasm)\/[\w.-]+$/.test(req.url)) {
    req.url = req.url.slice('/pdf-assets'.length)
    return pdfAssets(req, res)
  }
  serve(req, res)
})

const serve = development
  ? (await (await import('vite')).createServer({
      server: { middlewareMode: true, hmr: { server }, cors: false },
    })).middlewares
  : sirv('dist', { etag: true })

server.listen(port, '127.0.0.1', () => console.log('ResearchPal is running at http://127.0.0.1:' + port))
