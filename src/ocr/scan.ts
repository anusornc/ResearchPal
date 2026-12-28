import type { PDFPageProxy } from 'pdfjs-dist'
import type { Rect } from '../reader/annotations.ts'
import { orderRecognized } from '../reader/readingLines.ts'
import { additionalLines, type OcrLine } from './model.ts'

async function nativeText(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 })
  const rects: Rect[] = []
  const { items } = await page.getTextContent()
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
    const w = item.width * viewport.userUnit, h = item.height * viewport.userUnit
    rects.push({
      x: x! / viewport.width, y: (y! - .85 * h) / viewport.height,
      w: w / viewport.width, h: h / viewport.height,
    })
  }
  return rects
}

// Use a consistent resolution independent of the reader's zoom or device.
// Only a single rendered page is transferred to the local worker at a time.
async function rasterize(page: PDFPageProxy, region: Rect, signal: AbortSignal) {
  const view = page.getViewport({ scale: 1 })
  const scale = Math.min(2200 / Math.max(region.w * view.width, region.h * view.height), 6000 / Math.max(view.width, view.height))
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(region.w * viewport.width))
  canvas.height = Math.max(1, Math.ceil(region.h * viewport.height))
  const transform = [1, 0, 0, 1, -region.x * viewport.width, -region.y * viewport.height]
  const render = page.render({ canvas, viewport, transform, background: 'white', annotationMode: 0 })
  const cancel = () => render.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await render.promise
    signal.throwIfAborted()
    return await createImageBitmap(canvas)
  } finally {
    signal.removeEventListener('abort', cancel)
    canvas.width = canvas.height = 0
  }
}

function readImage(worker: Worker, image: ImageBitmap, signal: AbortSignal) {
  return new Promise<OcrLine[]>((resolve, reject) => {
    function finish(lines?: OcrLine[]) {
      signal.removeEventListener('abort', cancel)
      clearTimeout(timeout)
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      if (lines) resolve(lines)
      else reject(new Error('OCR unavailable'))
    }
    const cancel = () => finish()
    const timeout = window.setTimeout(cancel, 120_000)
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = event => finish(event.data)
    worker.onerror = worker.onmessageerror = cancel
    try { worker.postMessage(image, [image]) } catch { image.close(); cancel() }
  })
}

export type Target = 'page' | 'all' | Rect

export function createScanner(signal: AbortSignal) {
  let worker: Worker | undefined
  const close = () => worker?.terminate()
  signal.addEventListener('abort', close, { once: true })
  return {
    close,
    async scan(page: PDFPageProxy, target: Target, previous: OcrLine[] = []) {
      const existing = await nativeText(page)
      signal.throwIfAborted()
      if (target === 'all' && existing.length) return
      const region = typeof target === 'object' ? target : { x: 0, y: 0, w: 1, h: 1 }
      const image = await rasterize(page, region, signal)
      if (signal.aborted) { image.close(); signal.throwIfAborted() }
      worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      const lines = await readImage(worker, image, signal)
      const positioned = lines.map(line => ({
        ...line, x: region.x + line.x * region.w, y: region.y + line.y * region.h,
        w: line.w * region.w, h: line.h * region.h,
      }))
      const fresh = additionalLines(positioned, [...existing, ...previous])
      return fresh.length ? orderRecognized([...previous, ...fresh]) : []
    },
  }
}
