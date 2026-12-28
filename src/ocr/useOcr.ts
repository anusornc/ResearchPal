import { useCallback, useEffect, useRef, useState } from 'react'
import type { Paper } from '../reader/pdf.ts'
import { library } from '../reader/library.ts'
import type { OcrLine, OcrPages } from './model.ts'
import { createScanner, type Target } from './scan.ts'

export function useOcr(paper: Paper, initial: OcrPages, available: boolean) {
  const [pages, setPages] = useState<OcrPages>(initial)
  const [saved, setSaved] = useState(() => new Set(initial.keys()))
  const [picking, setPicking] = useState<{ page: number, keep: boolean }>()
  const [progress, setProgress] = useState<{ page: number, all: boolean }>()
  const [notice, setNotice] = useState('')
  const [open, setOpen] = useState(false)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => {
    pending.current?.abort()
    pending.current = null
  }, [])

  const changePage = useCallback(() => {
    setNotice('')
    setPicking(undefined)
  }, [])

  async function remember(page: number, lines: OcrLine[] | null) {
    await library.saveOcr(paper.hash, page, lines)
    setSaved(prev => {
      const next = new Set(prev)
      if (lines) next.add(page)
      else next.delete(page)
      return next
    })
  }

  async function edit(page: number, lines: OcrLine[], keep: boolean) {
    if (keep || saved.has(page)) await remember(page, keep ? lines : null)
    setPages(prev => new Map(prev).set(page, lines))
    setNotice(keep ? 'OCR updated in this browser.' : 'OCR updated for this session.')
  }

  async function clear() {
    if (available) await library.clearOcr(paper.hash)
    setSaved(new Set())
    setPages(new Map())
    setNotice('')
    setOpen(false)
  }

  function pick(page: number, keep: boolean) {
    setOpen(false)
    setNotice('')
    setPicking({ page, keep })
  }

  async function start(current: number, target: Target, keep: boolean) {
    const all = target === 'all'
    setPicking(undefined)
    if (pending.current) return
    const controller = new AbortController()
    const { signal } = controller
    const scanner = createScanner(signal)
    pending.current = controller
    setOpen(false)
    setNotice('')
    let found = 0, scanned = 0, missed = 0
    let saveFailed = false
    try {
      for (let n = all ? 1 : current; n <= (all ? paper.pdf.numPages : current); n++) {
        if (all && pages.has(n)) continue
        setProgress({ page: n, all })
        const page = await paper.pdf.getPage(n)
        signal.throwIfAborted()
        const previous = pages.get(n)
        const lines = await scanner.scan(page, target, previous).finally(() => page.cleanup())
        signal.throwIfAborted()
        if (!lines) continue
        scanned++
        if (lines.length) {
          found++
          setPages(prev => new Map(prev).set(n, lines))
        } else missed++
        const toSave = lines.length ? lines : previous
        if (keep && toSave && !saveFailed && (lines.length || !saved.has(n))) {
          try { await remember(n, toSave) } catch { saveFailed = true }
          signal.throwIfAborted()
        }
      }
      if (saveFailed) setNotice('Some OCR text could not be saved. It is available until you close this paper.')
      else if (!all && !found && keep && pages.has(current) && !saved.has(current)) {
        setNotice('Saved this page’s text. No new lines found.')
      } else if (found) {
        const result = all ? 'Recognized text on ' + found + (found === 1 ? ' page.' : ' pages.') : 'Text ready on page ' + current + '.'
        setNotice(result + (missed ? ' No text found on ' + missed + (missed === 1 ? ' page.' : ' pages.') : ' Check the scan before quoting.'))
      }
      else setNotice(scanned ? 'No new printed text found. Try a clearer, upright scan.' : 'No unprocessed scans found. Use This page for text inside images.')
    } catch {
      if (pending.current !== controller) return
      setNotice(signal.aborted ? 'OCR stopped. Completed pages are still available.' :
        'OCR could not finish. Check that this browser supports WebAssembly and try again.')
    } finally {
      scanner.close()
      if (pending.current === controller) {
        pending.current = null
        setProgress(undefined)
      }
    }
  }

  return {
    pages, saved, available, progress, notice, open, setOpen, start, edit, clear, pick, picking, changePage,
    cancelPick: () => setPicking(undefined),
    stop: () => pending.current?.abort(), dismiss: () => setNotice(''),
  }
}

export type Ocr = ReturnType<typeof useOcr>
