import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import {
  Bookmark, ChevronLeft, ChevronRight, Compass, Highlighter, Maximize, Minimize, Minus, MousePointer2,
  MoveHorizontal, PanelLeft, PanelRightOpen, Plus, ScanText, Search, Volume2,
} from 'lucide-react'
import { IconButton, Palette } from '../components/Controls.tsx'
import { OcrControls } from '../ocr/OcrControls.tsx'
import type { Ocr } from '../ocr/useOcr.ts'
import type { SpokenLine } from './useSpeech.ts'
import { ReadAloud } from './ReadAloud.tsx'
import { skimRects } from './guidePage.ts'
import { categoryColors, type SkimHighlight } from './aiGuide.ts'
import type { SkimControls } from './useSkimming.ts'
import { randomId } from './identifiers.ts'
import { PdfPage } from './PdfPage.tsx'
import { Thumbnails } from './Thumbnails.tsx'
import { FindBar, type SearchSelection } from './FindBar.tsx'
import { LineTools, useLineGuide } from './LineGuide.tsx'
import { guideFor, type LineCursor, type Progress } from './guides.ts'
import { penSelection, usePinch } from './gestures.ts'
import { noteAt, selectedPassage } from './selection.ts'
import { normalizeRects, type Bookmark as PageBookmark, type MarkColor, type Note, type Passage } from './annotations.ts'
import { maxPassage } from '../shared/contracts.ts'
import type { Position } from './notebook.ts'
import { readPosition, savePosition } from './storage.ts'
import type { Paper } from './pdf.ts'

export type ReaderHandle = {
  listenToAnswer: (note?: Note) => void
  skimNote: (item: SkimHighlight) => Promise<Note | undefined>
  jump: (page: number, fraction?: number) => void
  currentPage: number
  flush: () => void
  restore: (position: Position) => void
  find: () => void
}

interface ReaderProps {
  ref: Ref<ReaderHandle>
  paper: Paper
  ocr: Ocr
  guide?: Progress
  showGuide: () => void
  moveLine: (cursor: LineCursor) => void
  pauseGuide: () => void
  notes: Note[]
  skim?: Pick<SkimControls, 'items' | 'current' | 'opacity' | 'visible' | 'step' | 'choose'>
  bookmarks: PageBookmark[]
  toggleBookmark: (page: number) => void
  active?: string
  onSelect: (selection: Passage, color: MarkColor) => void
  onOpen: (note: Note) => void
  onMessage: (s: string) => void
  panelOpen: boolean
  setPanel: (open: boolean) => void
  focus: boolean
  toggleFocus: () => void
}

const zoomSteps = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]
const breakpoint = '(max-width: 860px)'

export function Reader({ ref, paper, ocr, notes, skim, bookmarks, toggleBookmark, active, onSelect, onOpen, onMessage,
  panelOpen, setPanel, focus, toggleFocus, guide, showGuide, moveLine, pauseGuide }: ReaderProps) {
  const cursor = guide?.id === 'lines' && !guide.finished ? guide.line : undefined
  const reader = useRef<HTMLElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  const [resume, setResume] = useState(() => readPosition(paper.hash, paper.pdf.numPages))
  const [zoom, setZoom] = useState(resume.zoom)
  const [current, setCurrent] = useState(resume.page)
  const [scans, setScans] = useState<ReadonlySet<number>>(() => new Set())
  const markScan = useCallback((page: number) => {
    setScans(prev => prev.has(page) ? prev : new Set(prev).add(page))
  }, [])
  const [editing, setEditing] = useState<string | null>(null)
  const [pages, setPages] = useState(false)
  const [find, setFind] = useState(false)
  const [player, setPlayer] = useState<{ answer?: number, note?: Note }>()
  const [spoken, setSpoken] = useState<SpokenLine>()
  const [search, setSearch] = useState<SearchSelection | null>(null)
  const match = search?.active
  const [nearby, setNearby] = useState(() => new Set([resume.page]))
  const [marker, setMarker] = useState(true)
  const [selection, setSelection] = useState<Passage>()
  const [color, setColor] = useState<MarkColor>('yellow')
  const [mobilePalette, setMobilePalette] = useState(false)
  const position = useRef(resume)
  const timer = useRef<number | undefined>(undefined)
  const booked = useMemo(() => new Set(bookmarks.map(b => b.page)), [bookmarks])
  const selecting = useRef(false)
  const count = paper.pdf.numPages
  const natural = paper.size.width * 96 / 72
  const scale = zoom === 'initial' ? Math.min(1, available / natural) : zoom === 'fit' ? available / natural : zoom
  const width = Math.round(natural * scale)
  const grouped = useMemo(() => Map.groupBy(notes, note => note.page), [notes])
  const skimmed = useMemo(() => skim?.visible ? Map.groupBy(skim.items, item => item.page) : undefined,
    [skim?.visible, skim?.items])
  const lines = useLineGuide(paper, cursor, moveLine, ocr.pages)
  const marked = match ?? lines.line ?? spoken
  useEffect(() => {
    if (!spoken) return
    if (spoken.page !== position.current.page) scrollToPage(spoken.page, spoken.fraction)
    if (cursor && (cursor.page !== spoken.page || cursor.index !== spoken.index)) {
      moveLine({ page: spoken.page, index: spoken.index })
    }
  }, [spoken])
  useEffect(() => { if (match) scrollToPage(match.page) }, [match])
  useEffect(() => {
    if (!cursor) return
    setFind(false)
    setSearch(null)
    const sheet = area.current?.querySelector<HTMLElement>('[data-page="' + cursor.page + '"]')
    const view = area.current?.getBoundingClientRect()
    if (!sheet || !view) return
    const bounds = sheet.getBoundingClientRect()
    if (bounds.top >= view.bottom || bounds.bottom <= view.top || !lines.count) {
      scrollToPage(cursor.page, lines.line?.fraction)
    }
  }, [cursor, lines.line, lines.count])

  const flushPosition = useCallback(() => {
    if (timer.current === undefined) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    savePosition(paper.hash, position.current)
  }, [paper.hash])

  useEffect(() => {
    window.addEventListener('pagehide', flushPosition)
    document.addEventListener('visibilitychange', flushPosition)
    return () => {
      window.removeEventListener('pagehide', flushPosition)
      document.removeEventListener('visibilitychange', flushPosition)
      flushPosition()
    }
  }, [flushPosition])

  function scrollToPage(number: number, fraction = 0) {
    const el = area.current!
    const page = Math.max(1, Math.min(count, number))
    const sheet = el.querySelector<HTMLElement>('[data-page="' + page + '"]')
    if (!sheet) return
    const start = sheet.offsetTop - el.querySelector<HTMLElement>('.sheet')!.offsetTop
    el.scrollTop = start + Math.max(0, fraction * sheet.offsetHeight - el.clientHeight * .22)
    position.current = { ...position.current, page, fraction: (el.scrollTop - start) / sheet.offsetHeight }
    savePosition(paper.hash, position.current)
    setCurrent(page)
    setEditing(null)
    if (matchMedia(breakpoint).matches) setPages(false)
  }
  function jump(number: number, fraction = 0) {
    scrollToPage(number, fraction)
    if (cursor) lines.startPage(number, fraction)
  }
  function openFind() {
    if (matchMedia(breakpoint).matches) setPanel(false)
    setMobilePalette(false)
    setFind(true)
    const input = reader.current?.querySelector<HTMLInputElement>('.find-bar input')
    input?.focus()
    input?.select()
  }
  function closeFind() {
    setFind(false)
    setSearch(null)
    reader.current?.querySelector<HTMLButtonElement>('.find-tool')?.focus({ preventScroll: true })
  }
  function highlightLine() {
    const line = lines.line
    if (!line) return
    if (line.text.length > maxPassage) { onMessage('This line is too long. Drag to highlight a shorter passage.'); return }
    const sheet = area.current?.querySelector<HTMLElement>('[data-page="' + line.page + '"]')
    if (!sheet) return
    const boxes = [...sheet.querySelectorAll('.line-focus')].map(el => el.getBoundingClientRect())
    const rects = normalizeRects(boxes, sheet.getBoundingClientRect())
    if (!rects.length) {
      setFind(false)
      setSearch(null)
      scrollToPage(line.page, line.fraction)
      onMessage('Wait for the line marker, then highlight the line.')
      return
    }
    onSelect({ page: line.page, text: line.text, rects, ocr: line.ocr }, color)
  }
  function restore(next: Position) {
    position.current = next
    setZoom(next.zoom)
    setCurrent(next.page)
    setResume(next)
    savePosition(paper.hash, next)
  }
  useImperativeHandle(ref, () => ({
    jump, currentPage: current, flush: flushPosition, restore, find: openFind,
    listenToAnswer(note) { setPlayer(prev => ({ answer: (prev?.answer ?? 0) + 1, note })) },
    async skimNote(item) {
      jump(item.page, item.fraction)
      const sheet = area.current?.querySelector<HTMLElement>('[data-page="' + item.page + '"]')
      if (!sheet) return
      const until = performance.now() + 8000
      while (sheet.isConnected && performance.now() < until) {
        const runs: HTMLElement[] = []
        for (const span of sheet.querySelectorAll<HTMLElement>('[data-run]')) runs[Number(span.dataset.run)] = span
        if (runs.length) {
          const rects = skimRects(item, runs, sheet.getBoundingClientRect())
          if (rects.length) return {
            id: randomId(), page: item.page, text: item.text, ocr: item.ocr, rects, color: categoryColors[item.category],
            answer: item.explanation, source: item.source, followUps: [],
          }
        }
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
      if (sheet.isConnected) onMessage('Could not locate this passage. Try zooming out and selecting it again.')
    },
  }))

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
    const { page, fraction, horizontal } = position.current
    const sheet = el.querySelector<HTMLElement>('[data-page="' + page + '"]')
    if (sheet) {
      el.scrollTop = sheet.offsetTop - el.querySelector<HTMLElement>('.sheet')!.offsetTop + fraction * sheet.offsetHeight
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) * horizontal)
      if (position.current.zoom !== zoom) {
        position.current = { ...position.current, zoom }
        savePosition(paper.hash, position.current)
      }
    }
  }, [width, zoom, paper.hash, resume])
  usePinch(area, scale, setZoom, !!ocr.picking)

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
    if (!width) return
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
    const fraction = (el.scrollTop + sheets[0]!.offsetTop - sheet.offsetTop) / sheet.offsetHeight
    const maxLeft = el.scrollWidth - el.clientWidth
    position.current = {
      page: low + 1, fraction: Math.max(-1, Math.min(1, fraction)), zoom,
      horizontal: maxLeft > 0 ? Math.min(1, Math.max(0, el.scrollLeft / maxLeft)) : .5,
    }
    timer.current ??= window.setTimeout(flushPosition, 150)
    if (low + 1 !== current) flushPosition()
    setCurrent(low + 1)
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        openFind()
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing &&
          !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) {
        const key = e.key.toLowerCase()
        if (key === 'b' && !e.repeat) toggleBookmark(current)
        if ((skim || cursor) && (key === 'j' || key === 'k')) {
          e.preventDefault()
          const direction = key === 'j' ? 1 : -1
          if (skim) skim.step(direction)
          else lines.step(direction)
        }
      }
      if (e.key === 'Escape' && !e.isComposing) {
        if (ocr.picking) ocr.cancelPick()
        else if (find) closeFind()
        else if (pages) setPages(false)
        else if (focus) toggleFocus()
        setMobilePalette(false)
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [find, pages, focus, toggleFocus, current, toggleBookmark, skim, cursor, lines, ocr])

  useEffect(() => {
    if (!marker) {
      // Keep the last plain selection while focus moves to the audio controls.
      function rememberSelection() {
        if (!area.current || window.getSelection()?.isCollapsed) return
        const chosen = selectedPassage(area.current)
        if (chosen && typeof chosen !== 'string') setSelection(chosen)
      }
      document.addEventListener('pointerup', rememberSelection)
      document.addEventListener('keyup', rememberSelection)
      document.addEventListener('touchend', rememberSelection)
      return () => {
        document.removeEventListener('pointerup', rememberSelection)
        document.removeEventListener('keyup', rememberSelection)
        document.removeEventListener('touchend', rememberSelection)
      }
    }
    setSelection(undefined)
    const pen = penSelection(area.current!)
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
      if (!navigator.maxTouchPoints || pen.drawing()) return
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
      pen.remove()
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

  return <section ref={reader} className="reader" aria-label="PDF reader">
    <div className="reader-tools" role="toolbar" aria-label="Reader controls">
      <div className="tools-group nav-tools">
        <IconButton label="Page thumbnails" aria-pressed={pages} onClick={() => setPages(!pages)}><PanelLeft /></IconButton>
        <IconButton label="Find in PDF" className="find-tool" title="Find in PDF (⌘F / Ctrl+F)"
          aria-keyshortcuts="Meta+F Control+F" aria-pressed={find} onClick={find ? closeFind : openFind}>
          <Search/><span>Find</span>
        </IconButton>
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
        <IconButton className="speech-tool" label="Read aloud" aria-expanded={!!player}
          onClick={() => setPlayer(player ? undefined : {})}><Volume2/><span>Read aloud</span></IconButton>
        <IconButton className="ocr-tool" label="Text recognition (OCR)" title="Recognize text in images (OCR)"
          disabled={!!ocr.progress || !!ocr.picking} onClick={() => ocr.setOpen(true)}><ScanText/><span>OCR</span></IconButton>
        <IconButton label={booked.has(current) ? 'Remove bookmark from page ' + current : 'Bookmark page ' + current}
          aria-keyshortcuts="B" aria-pressed={booked.has(current)} onClick={() => toggleBookmark(current)}>
          <Bookmark fill={booked.has(current) ? 'currentColor' : 'none'}/>
        </IconButton>
        <IconButton className="focus" label={focus ? 'Exit focus mode' : 'Focus mode'} onClick={toggleFocus}>{focus ? <Minimize /> : <Maximize />}</IconButton>
        {!panelOpen && !focus && <IconButton label="Open assistant" onClick={() => setPanel(true)}><PanelRightOpen/></IconButton>}
      </div>
    </div>
    {player && <ReadAloud key={player.answer ?? 0} playAnswer={!!player.answer} page={current} paper={paper} ocr={ocr.pages} mark={setSpoken}
      line={lines.line} selection={selection} note={player.note ?? notes.find(n => n.id === active)} goTo={scrollToPage} close={() => setPlayer(undefined)}/>}
    <OcrControls ocr={ocr} page={current} paper={paper} scanned={scans.has(current)}/>
    {cursor && <LineTools guide={lines} highlight={highlightLine} pause={pauseGuide}/>}
    {guide && !cursor && !panelOpen && !focus && <button className="guide-return" aria-label="Return to reading guide" onClick={showGuide}>
      <Compass size={16}/><strong>{guide.finished ? 'Review guide' : 'Step ' + (guide.step + 1)}</strong>
      <span>{guide.finished ? guideFor(guide.id).title : guideFor(guide.id).steps[guide.step]!.title}</span>
      <ChevronRight size={15}/>
    </button>}
    {find && <FindBar paper={paper} ocr={ocr.pages} onChange={setSearch} close={closeFind} />}
    <div className="viewer">
      {pages && <Thumbnails paper={paper} current={current} bookmarks={booked} jump={jump} close={() => setPages(false)} />}
      <div ref={area} className={'reader-scroll' + (marker ? ' marking' : '')} data-skimming={skim?.visible || undefined} onScroll={trackPage}
        onPointerDown={e => {
          setMobilePalette(false)
          if (!marker) setSelection(undefined)
          selecting.current = !!(e.target as HTMLElement).closest('.textLayer')
        }}
        onClick={e => {
          if (!window.getSelection()?.isCollapsed) return
          const sheet = (e.target as HTMLElement).closest<HTMLElement>('.sheet')
          if (!sheet) return
          if (skim?.visible) {
            for (const mark of sheet.querySelectorAll<HTMLElement>('[data-skim]')) {
              const box = mark.getBoundingClientRect()
              if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) continue
              const item = skim.items.find(item => item.id === mark.dataset.skim)
              if (item) { skim.choose(item); return }
            }
          }
          const hit = noteAt(sheet, notes, e.clientX, e.clientY)
          const run = (e.target as HTMLElement).closest<HTMLElement>('[data-run]')
          if (cursor && run) lines.readAt(Number(sheet.dataset.page), Number(run.dataset.run))
          if (hit) onOpen(hit)
        }}>
        <div className="sheets" style={{ minWidth: width + 24 }}>
          {Array.from({ length: count }, (_, i) =>
            <PdfPage key={i} number={i + 1} width={width} nearby={nearby.has(i+1)} paper={paper}
              skim={skimmed?.get(i+1)} skimActive={skim?.current?.id} opacity={skim && skim.opacity / 100}
              recognized={ocr.pages.get(i+1)} markScan={markScan}
              pick={ocr.picking?.page === i + 1 ? region => void ocr.start(i + 1, region, ocr.picking!.keep) : undefined}
              active={active} notes={grouped.get(i+1) ?? []} match={marked?.page === i+1 ? marked : null}
              hits={search?.pages.get(i+1)}
              matchStyle={match ? 'search-hit' : lines.line ? 'line-focus' : 'speech-focus'} />
          )}
        </div>
      </div>
    </div>
  </section>
}
