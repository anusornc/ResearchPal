import { useEffect, useRef, useState } from 'react'
import type { PDFPageProxy, RenderTask, TextLayer as TextLayerType } from 'pdfjs-dist'
import { normalizeRects, type Note, type Rect } from './annotations.ts'
import type { Match } from './FindBar.tsx'
import type { Paper } from './pdf.ts'

export const rectStyle = (rect: Rect) => ({
  left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.w * 100 + '%', height: rect.h * 100 + '%',
})

interface PageProps {
  paper: Paper
  number: number
  width: number
  nearby: boolean
  notes: Note[]
  active?: string
  match: Match | null
}

export function PdfPage({ paper, number, width, nearby, notes, active, match }: PageProps) {
  const surface = useRef<HTMLDivElement>(null)
  const textSpans = useRef<HTMLElement[]>([])
  const [matches, setMatches] = useState<Rect[]>([])
  const [ratio, setRatio] = useState(paper.size.height / paper.size.width)
  const [status, setStatus] = useState<'loading' | 'ready' | 'scan' | 'error'>('loading')
  useEffect(() => {
    if (!nearby || !width) return
    const target = surface.current!
    let disposed = false
    let render: RenderTask | undefined
    let text: TextLayerType | undefined
    let page: PDFPageProxy | undefined
    setStatus('loading')
    async function paint() {
      const [{ TextLayer }, pdfPage] = await Promise.all([import('pdfjs-dist'), paper.pdf.getPage(number)])
      if (disposed) return
      page = pdfPage
      const natural = page.getViewport({ scale: 1 })
      const scale = width / natural.width
      const viewport = page.getViewport({ scale })
      setRatio(viewport.height / viewport.width)
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(12_000_000 / (width * viewport.height)))
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(width * ratio)
      canvas.height = Math.ceil(viewport.height * ratio)
      canvas.setAttribute('aria-hidden', 'true')
      const layer = document.createElement('div')
      layer.className = 'textLayer'
      layer.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit))
      target.replaceChildren(canvas, layer)
      render = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0], background: 'white' })
      text = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport })
      await Promise.all([render.promise, text.render()])
      if (disposed) return
      textSpans.current = text.textDivs
      setStatus(text.textContentItemsStr.some(value => value.trim()) ? 'ready' : 'scan')
    }
    void paint().catch(() => { if (!disposed) setStatus('error') })
    return () => {
      disposed = true
      render?.cancel()
      text?.cancel()
      textSpans.current = []
      page?.cleanup()
      target.replaceChildren()
    }
  }, [paper, number, width, nearby])

  useEffect(() => {
    setMatches([])
    if (!match || status !== 'ready' || !nearby) return
    const start = textSpans.current[match.first]?.firstChild
    const end = textSpans.current[match.last]?.firstChild
    if (!start || !end) return
    const range = document.createRange()
    range.setStart(start, Math.min(match.start, start.textContent?.length ?? 0))
    range.setEnd(end, Math.min(match.end, end.textContent?.length ?? 0))
    setMatches(normalizeRects([...range.getClientRects()], surface.current!.getBoundingClientRect()))
    const frame = requestAnimationFrame(() => start.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' }))
    return () => cancelAnimationFrame(frame)
  }, [match, status, nearby, width])

  return (
    <article className="sheet" data-page={number} aria-label={'Page ' + number} style={{ width, height: width * ratio }}>
      <div className="surface" ref={surface} />
      {matches.map((rect, i) => <span className="search-hit" key={i} style={rectStyle(rect)} />)}
      {nearby && notes.map(note => note.rects.map((rect, i) => (
        <span key={note.id + '-' + i} data-highlight={note.id} data-color={note.color}
          className={'mark' + (note.id === active ? ' current' : '')} style={rectStyle(rect)} />
      )))}
      {nearby && status === 'scan' && <div className="scan-warning">No selectable text on this page. Use a PDF with OCR to highlight it.</div>}
      {nearby && status === 'error' && <div className="page-error">Could not display page {number}.</div>}
    </article>
  )
}
