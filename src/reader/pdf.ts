import { documentHash } from './identifiers.ts'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type Sample = 'paper' | 'scan'
export const maxPdfSize = 120 * 1024 * 1024

export interface Paper {
  name: string
  hash: string
  sample: Sample | false
  blob: Blob
  pdf: PDFDocumentProxy
  task: PDFDocumentLoadingTask
  size: { width: number, height: number }
}

export async function openPaper(file: File | undefined, signal: AbortSignal, expectedHash?: string, sample: Sample = 'paper'): Promise<Paper> {
  if (file && file.size > maxPdfSize) throw new Error('Choose a PDF smaller than 120 MB.')
  const path = sample === 'scan' ? '/scanned-reading.pdf' : '/spacing-effect.pdf'
  const name = file?.name ?? (sample === 'scan' ? 'Reading a small study.pdf' : 'The Spacing Effect in Human Memory.pdf')
  const blob: Blob = file ?? await (await fetch(path, { signal })).blob()
  const data = await blob.arrayBuffer()
  const signature = new TextDecoder().decode(data.slice(0, 1024))
  if (!signature.includes('%PDF-')) throw new Error('This file is not a readable PDF. Choose another file.')
  const hash = await documentHash(data)
  if (expectedHash && hash !== expectedHash) throw new Error('This is a different PDF. Choose the original file to resume your notes.')
  const { GlobalWorkerOptions, getDocument } = await import('pdfjs-dist')
  signal.throwIfAborted()
  GlobalWorkerOptions.workerSrc = pdfWorker
  const base = new URL('/pdf-assets/', location.href).href
  const task = getDocument({
    data, cMapUrl: base + 'cmaps/', standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', useWorkerFetch: true,
  })
  const destroy = () => { void task.destroy().catch(() => {}) }
  signal.addEventListener('abort', destroy, { once: true })
  try {
    const pdf = await task.promise
    const page = await pdf.getPage(1)
    const { width, height } = page.getViewport({ scale: 1 })
    return { name, sample: file ? false : sample, hash, blob, pdf, task, size: { width, height } }
  } catch (error) {
    if (!signal.aborted) destroy()
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error('This PDF is password protected. Open an unlocked copy to highlight text.')
    }
    throw new Error('This PDF could not be opened. It may be damaged or incomplete.')
  } finally {
    signal.removeEventListener('abort', destroy)
  }
}

export function download(blob: Blob, name: string) {
  if (import.meta.env.MODE === 'tablet') {
    void import('../tablet/native.ts').then(({ shareExport, exportFailure }) => shareExport(blob, name).catch(exportFailure))
    return
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10000)
}
