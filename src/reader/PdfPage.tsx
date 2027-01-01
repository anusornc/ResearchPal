import { useEffect, useRef, useState } from 'react'
import type { PDFPageProxy, RenderTask, TextLayer as TextLayerType } from 'pdfjs-dist'
import { normalizeRects, type Note, type Rect } from './annotations.ts'
import type { Match } from './search.ts'
import type { Paper } from './pdf.ts'
import { AreaPicker } from '../ocr/AreaPicker.tsx'
import type { OcrLine } from '../ocr/model.ts'
import { categoryColors, type SkimHighlight } from './aiGuide.ts'
import { skimRects } from './guidePage.ts'

export const rectStyle = (rect: Rect) => ({
  left: rect.x * 100 + '%', top: rect.y * 100 + '%', width: rect.w * 100 + '%', height: rect.h * 100 + '%',
})

function horizontalOffset(box: DOMRect, view: DOMRect) {
  return box.left < view.left || box.left >= view.right || (box.right > view.right && box.width < view.width)
    ? box.left - view.left - 18 : 0
}

function matchRects(match: Match, spans: HTMLElement[], page: DOMRect) {
  const boxes: DOMRect[] = []
  for (let i = match.first; i <= match.last; i++) {
    const node = spans[i]?.firstChild
    if (!node) continue
    const length = node.textContent?.length ?? 0
    const range = document.createRange()
    range.setStart(node, i === match.first ? Math.min(match.start, length) : 0)
    range.setEnd(node, i === match.last ? Math.min(match.end, length) : length)
    boxes.push(...range.getClientRects())
  }
  return normalizeRects(boxes, page)
}

interface PageProps {
  paper: Paper
  number: number
  width: number
  nearby: boolean
  notes: Note[]
  skim?: SkimHighlight[]
  skimActive?: string
  opacity?: number
  active?: string
  match: Match | null
  hits?: Match[]
  matchStyle: 'search-hit' | 'line-focus' | 'speech-focus'
  recognized?: OcrLine[]
  pick?: (region: Rect) => void
  markScan: (page: number) => void
}

function appendRecognized(layer: HTMLElement, lines: OcrLine[], width: number, height: number) {
  const spans = lines.map(line => {
    const span = document.createElement('span')
    span.textContent = line.text
    span.dataset.ocr = 'true'
    span.dir = 'ltr'
    span.style.left = line.x * 100 + '%'
    span.style.top = line.y * 100 + '%'
    span.style.font = line.h * height + 'px / 1 Arial, sans-serif'
    layer.append(span, document.createElement('br'))
    return span
  })
  // Measure once at the actual zoom, then stretch each invisible span onto its
  // own line. The underlying image and existing PDF text are left untouched.
  const widths = spans.map(span => span.getBoundingClientRect().width)
  spans.forEach((span, i) => {
    span.style.transform = 'scaleX(' + lines[i]!.w * width / Math.max(1, widths[i]!) + ')'
  })
  return spans
}

export function PdfPage({ paper, number, width, nearby, notes, active, match, hits, matchStyle, recognized, markScan, pick,
  skim, skimActive, opacity }: PageProps) {
  const surface = useRef<HTMLDivElement>(null)
  const textSpans = useRef<HTMLElement[]>([])
  const [matches, setMatches] = useState<Rect[]>([])
  const [searchRects, setSearchRects] = useState<Rect[][]>([])
  const [overlays, setOverlays] = useState<{ item: SkimHighlight, rects: Rect[] }[]>([])
  const scrolled = useRef<{ match: Match, width: number } | null>(null)
  const [ratio, setRatio] = useState(paper.size.height / paper.size.width)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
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
      if (!text.textContentItemsStr.some(value => value.trim())) markScan(number)
      textSpans.current = recognized
        ? [...text.textDivs, ...appendRecognized(layer, recognized, width, viewport.height)]
        : text.textDivs
      textSpans.current.forEach((span, index) => { span.dataset.run = String(index) })
      setStatus('ready')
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
  }, [paper, number, width, nearby, recognized, markScan])

  useEffect(() => {
    if (!skim || !nearby || status !== 'ready') {
      setOverlays(old => old.length ? [] : old)
      return
    }
    const bounds = surface.current!.getBoundingClientRect()
    setOverlays(skim.map(item => ({ item, rects: skimRects(item, textSpans.current, bounds) })))
  }, [skim, status, width, nearby])

  // Page navigation positions the source vertically. At high zoom the
  // relevant column can still be outside the horizontal viewport.
  const selectedSource = overlays.find(overlay => overlay.item.id === skimActive)?.item
  useEffect(() => {
    if (!selectedSource || status !== 'ready') return
    const area = surface.current?.closest<HTMLElement>('.reader-scroll')
    const mark = surface.current?.parentElement?.querySelector('.skim-mark.current')
    if (!area || !mark || area.scrollWidth <= area.clientWidth) return
    const box = mark.getBoundingClientRect()
    const view = area.getBoundingClientRect()
    if (box.bottom <= view.top || box.top >= view.bottom) return
    const left = horizontalOffset(box, view)
    if (left) area.scrollBy({ left })
  }, [selectedSource, status, width])

  // Measure the visible text layer once per search or reflow, not on each
  // press of Next. Offscreen pages have no DOM ranges to keep in memory.
  useEffect(() => {
    if (!hits || !nearby || status !== 'ready') {
      setSearchRects(old => old.length ? [] : old)
      return
    }
    const bounds = surface.current!.getBoundingClientRect()
    setSearchRects(hits.map(hit => matchRects(hit, textSpans.current, bounds)))
  }, [hits, nearby, status, width])

  useEffect(() => {
    setMatches([])
    if (!match) { scrolled.current = null; return }
    if (status !== 'ready' || !nearby) return
    const start = textSpans.current[match.first]?.firstChild
    if (!start) return
    if (matchStyle !== 'search-hit') {
      setMatches(matchRects(match, textSpans.current, surface.current!.getBoundingClientRect()))
    }
    if (scrolled.current?.match === match && scrolled.current.width === width) return
    const frame = requestAnimationFrame(() => {
      scrolled.current = { match, width }
      const area = surface.current?.closest<HTMLElement>('.reader-scroll')
      const hit = matchStyle === 'search-hit' ? surface.current?.parentElement?.querySelector('.search-hit') : null
      const box = (hit ?? start.parentElement)?.getBoundingClientRect()
      if (!area || !box) return
      const view = area.getBoundingClientRect()
      const left = horizontalOffset(box, view)
      if (matchStyle === 'search-hit') {
        // Keep Find visible while the on-screen keyboard reduces the viewport.
        const viewport = window.visualViewport
        const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
        const visible = Math.max(0, Math.min(view.bottom, bottom) - view.top)
        area.scrollBy({ left, top: box.top - view.top - (visible - box.height) / 2 })
        return
      }
      // Reading down a paragraph should leave the page still until the next
      // line is close to the edge. Recheck the position after zoom or reflow.
      const top = box.top < view.top + 15 || box.bottom > view.bottom - 24 ?
        box.top - view.top - (view.height - box.height) / 2 : 0
      if (left || top) area.scrollBy({ left, top })
    })
    return () => cancelAnimationFrame(frame)
  }, [match, status, nearby, width, matchStyle])

  return (
    <article className="sheet" data-page={number} aria-label={'Page ' + number} style={{ width, height: width * ratio }}>
      <div className="surface" ref={surface} />
      {nearby && skim && overlays.map(({ item, rects }) => rects.map((rect, i) => (
        <span key={item.id + '-' + i} data-skim={item.id} data-category={item.category} data-color={categoryColors[item.category]}
          className={'skim-mark' + (item.id === skimActive ? ' current' : '')} style={{ ...rectStyle(rect), opacity }} />
      )))}
      {nearby && hits && searchRects.map((rects, i) => rects.map((rect, j) =>
        <span className={hits[i] === match ? 'search-hit' : 'search-other'} key={i + '-' + j}
          aria-hidden="true" style={rectStyle(rect)} />))}
      {match && matchStyle !== 'search-hit' && matches.map((rect, i) => <span className={matchStyle} key={i} style={rectStyle(rect)} />)}
      {nearby && notes.map(note => note.rects.map((rect, i) => (
        <span key={note.id + '-' + i} data-highlight={note.id} data-color={note.color}
          className={'mark' + (note.id === active ? ' current' : '')} style={rectStyle(rect)} />
      )))}
      {nearby && pick && <AreaPicker pick={pick}/>}
      {nearby && status === 'error' && <div className="page-error">Could not display page {number}.</div>}
    </article>
  )
}
