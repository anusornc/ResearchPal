import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import {
  ChevronLeft, ChevronRight, Highlighter, Maximize, Minimize, Minus, MousePointer2,
  MoveHorizontal, PanelLeft, PanelRightOpen, Plus, Search,
} from 'lucide-react'
import { IconButton, Palette } from '../components/Controls.tsx'
import { PdfPage } from './PdfPage.tsx'
import { Thumbnails } from './Thumbnails.tsx'
import { FindBar, type Match } from './FindBar.tsx'
import { noteAt, selectedPassage } from './selection.ts'
import type { MarkColor, Note, Passage } from './annotations.ts'
import type { Paper } from './pdf.ts'

export type ReaderHandle = { jump: (page: number, fraction?: number) => void }

interface ReaderProps {
  ref: Ref<ReaderHandle>
  paper: Paper
  notes: Note[]
  active?: string
  onSelect: (selection: Passage, color: MarkColor) => void
  onOpen: (note: Note) => void
  onMessage: (s: string) => void
  panelOpen: boolean
  showPanel: () => void
  focus: boolean
  toggleFocus: () => void
}

const zoomSteps = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]
const breakpoint = '(max-width: 860px)'

export function Reader({ ref, paper, notes, active, onSelect, onOpen, onMessage, panelOpen, showPanel, focus, toggleFocus }: ReaderProps) {
  const area = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  const [zoom, setZoom] = useState<'fit' | 'initial' | number>('initial')
  const [current, setCurrent] = useState(1)
  const [editing, setEditing] = useState<string | null>(null)
  const [pages, setPages] = useState(false)
  const [find, setFind] = useState(false)
  const [match, setMatch] = useState<Match | null>(null)
  const [nearby, setNearby] = useState(() => new Set([1]))
  const [marker, setMarker] = useState(true)
  const [color, setColor] = useState<MarkColor>('yellow')
  const [mobilePalette, setMobilePalette] = useState(false)
  const position = useRef({ page: 1, fraction: 0 })
  const selecting = useRef(false)
  const count = paper.pdf.numPages
  const natural = paper.size.width * 96 / 72
  const scale = zoom === 'initial' ? Math.min(1, available / natural) : zoom === 'fit' ? available / natural : zoom
  const width = Math.round(natural * scale)
  const grouped = useMemo(() => Map.groupBy(notes, note => note.page), [notes])
  useEffect(() => { if (match) jump(match.page) }, [match])

  function jump(number: number, fraction = 0) {
    const el = area.current!
    const page = Math.max(1, Math.min(count, number))
    const sheet = el.querySelector<HTMLElement>('[data-page="' + page + '"]')
    if (!sheet) return
    const y = sheet.offsetTop - 22 + (fraction ? fraction * sheet.offsetHeight - el.clientHeight * .22 : 0)
    el.scrollTop = Math.max(sheet.offsetTop - 22, y)
    setCurrent(page)
    setEditing(null)
    if (matchMedia(breakpoint).matches) setPages(false)
  }
  useImperativeHandle(ref, () => ({ jump }))

  useLayoutEffect(() => {
    const el = area.current!
    const observer = new ResizeObserver(() => {
      const padding = el.clientWidth <= 640 ? 24 : 64
      setAvailable(Math.max(160, el.clientWidth - padding))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (!width) return
    const el = area.current!
    const { page, fraction } = position.current
    const sheet = el.querySelector<HTMLElement>('[data-page="' + page + '"]')
    if (sheet) {
      el.scrollTop = sheet.offsetTop - 22 + fraction * sheet.offsetHeight
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
    }
  }, [width])

  useEffect(() => {
    const el = area.current!
    const observer = new IntersectionObserver(entries => {
      setNearby(prev => {
        const pages = new Set(prev)
        for (const entry of entries) {
          const n = Number((entry.target as HTMLElement).dataset.page)
          if (entry.isIntersecting) pages.add(n)
          else pages.delete(n)
        }
        return pages
      })
    }, { root: el, rootMargin: '720px 0px' })
    el.querySelectorAll('.sheet').forEach(node => observer.observe(node))
    return () => observer.disconnect()
  }, [paper])

  function trackPage() {
    const el = area.current!
    const pos = el.scrollTop + Math.min(200, el.clientHeight * .35)
    const sheets = el.querySelectorAll<HTMLElement>('.sheet')
    let low = 0, high = sheets.length - 1
    while (low < high) {
      const m = Math.ceil((low + high) / 2)
      if (sheets[m]!.offsetTop <= pos) low = m
      else high = m - 1
    }
    if (el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) low = sheets.length - 1
    const sheet = sheets[low]!
    position.current = { page: low + 1, fraction: (el.scrollTop + 22 - sheet.offsetTop) / sheet.offsetHeight }
    setCurrent(low + 1)
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFind(true)
        area.current?.parentElement?.querySelector<HTMLInputElement>('.find-bar input')?.focus()
      }
      if (e.key === 'Escape') {
        if (find) { setFind(false); setMatch(null) }
        else if (pages) setPages(false)
        else if (focus) toggleFocus()
        setMobilePalette(false)
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [find, pages, focus, toggleFocus])

  useEffect(() => {
    if (!marker) return
    let timer: number
    function finish() {
      if (!area.current) return
      const chosen = selectedPassage(area.current)
      if (!chosen) return
      if (typeof chosen === 'string') { onMessage(chosen); return }
      window.getSelection()?.removeAllRanges()
      onSelect(chosen, color)
    }
    function touchSelect() {
      if (!navigator.maxTouchPoints) return
      clearTimeout(timer)
      timer = window.setTimeout(finish, 700)
    }
    function end(e: PointerEvent) {
      if (e.button !== 0 || e.pointerType === 'touch' || !selecting.current) return
      selecting.current = false
      window.clearTimeout(timer)
      timer = window.setTimeout(finish, 10)
    }
    function keyEnd(e: KeyboardEvent) {
      if (e.key === 'Shift') finish()
    }
    document.addEventListener('selectionchange', touchSelect)
    document.addEventListener('pointerup', end)
    document.addEventListener('keyup', keyEnd)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', touchSelect)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('keyup', keyEnd)
    }
  }, [marker, color, onSelect, onMessage])

  function commitPage() {
    const n = Number(editing)
    if (Number.isInteger(n) && n >= 1 && n <= count) jump(n)
    setEditing(null)
  }
  function changeColor(next: MarkColor) {
    setMarker(true)
    setColor(next)
    setMobilePalette(false)
  }
  const smaller = zoomSteps.findLast(step => step < scale - .01)
  const bigger = zoomSteps.find(step => step > scale + .01)

  return <section className="reader" aria-label="PDF reader">
    <div className="reader-tools" role="toolbar" aria-label="Reader controls">
      <div className="tools-group nav-tools">
        <IconButton label="Page thumbnails" aria-pressed={pages} onClick={() => setPages(!pages)}><PanelLeft /></IconButton>
        <IconButton label="Find in PDF" aria-pressed={find} onClick={() => { setFind(!find); setMatch(null) }}><Search /></IconButton>
      </div>
      <span className="divider nav-divide"/>
      <div className="tools-group pagination">
        <IconButton label="Previous page" disabled={current === 1} onClick={() => jump(current - 1)}><ChevronLeft/></IconButton>
        <input aria-label="Page number" inputMode="numeric" value={editing ?? current}
          onFocus={e => { setEditing(String(current)); e.target.select() }}
          onChange={e => setEditing(e.target.value.replace(/\D/g, ''))}
          onBlur={commitPage} onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setEditing(null)
          }} />
        <span className="page-total">/ <span>{count}</span></span>
        <IconButton label="Next page" disabled={current === count} onClick={() => jump(current + 1)}><ChevronRight/></IconButton>
      </div>
      <span className="divider" />
      <div className="tools-group zoom-tools">
        <IconButton label="Zoom out" disabled={!smaller} onClick={() => { if (smaller) setZoom(smaller) }}><Minus /></IconButton>
        <button className="zoom-value" title="Reset zoom" onClick={() => setZoom('initial')}>{Math.round(scale * 100)}%</button>
        <IconButton label="Zoom in" disabled={!bigger} onClick={() => { if (bigger) setZoom(bigger) }}><Plus /></IconButton>
        <IconButton className="fit" label="Fit to width" aria-pressed={zoom === 'fit'} onClick={() => setZoom(zoom === 'fit' ? 'initial' : 'fit')}><MoveHorizontal /></IconButton>
      </div>
      <span className="divider" />
      <div className="tools-group annotate">
        <IconButton className="select-tool" label="Select text without highlighting" aria-pressed={!marker} onClick={() => setMarker(false)}><MousePointer2 /></IconButton>
        <IconButton label="Highlight text" aria-pressed={marker} data-color={color} className="marker"
          onClick={() => { setMarker(true); setMobilePalette(!mobilePalette) }}><Highlighter /></IconButton>
        <div className={'tool-palette' + (mobilePalette ? ' open' : '')}>
          <Palette value={color} onChange={changeColor} />
          <button className="plain-select" onClick={() => { setMarker(false); setMobilePalette(false) }}>Select only</button>
        </div>
      </div>
      <div className="tools-group view-tools">
        <IconButton className="focus" label={focus ? 'Exit focus mode' : 'Focus mode'} onClick={toggleFocus}>{focus ? <Minimize /> : <Maximize />}</IconButton>
        {!panelOpen && !focus && <IconButton label="Open assistant" onClick={showPanel}><PanelRightOpen/></IconButton>}
      </div>
    </div>
    <div className="viewer">
      {pages && <Thumbnails paper={paper} current={current} jump={jump} close={() => setPages(false)} />}
      {find && <FindBar paper={paper} onMatch={setMatch} close={() => { setFind(false); setMatch(null) }} />}
      <div ref={area} className={'reader-scroll' + (marker ? ' marking' : '')} onScroll={trackPage}
        onPointerDown={e => {
          setMobilePalette(false)
          selecting.current = !!(e.target as HTMLElement).closest('.textLayer')
        }}
        onClick={e => {
          if (!window.getSelection()?.isCollapsed) return
          const sheet = (e.target as HTMLElement).closest<HTMLElement>('.sheet')
          if (!sheet) return
          const hit = noteAt(sheet, notes, e.clientX, e.clientY)
          if (hit) onOpen(hit)
        }}>
        <div className="sheets" style={{ minWidth: width + 24 }}>
          {Array.from({ length: count }, (_, i) =>
            <PdfPage key={i} number={i + 1} width={width} nearby={nearby.has(i+1)} paper={paper}
              active={active} notes={grouped.get(i+1) ?? []} match={match?.page === i+1 ? match : null} />
          )}
        </div>
      </div>
    </div>
  </section>
}
