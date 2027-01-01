import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronUp, ChevronDown, List, LoaderCircle, Search, X } from 'lucide-react'
import { IconButton } from '../components/Controls.tsx'
import type { Paper } from './pdf.ts'
import type { OcrPages } from '../ocr/model.ts'
import { searchPage, type SearchHit } from './search.ts'

export interface SearchSelection {
  active: SearchHit
  pages: Map<number, SearchHit[]>
}

interface FindProps {
  paper: Paper
  ocr: OcrPages
  onChange: (selection: SearchSelection | null) => void
  close: () => void
}

const maxHits = 1000

export function FindBar({ paper, ocr, onChange, close }: FindProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchHit[]>([])
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const currentRow = useRef<HTMLButtonElement>(null)
  const pages = useMemo(() => Map.groupBy(results, hit => hit.page), [results])
  const active = results[index]
  const target = query.trim()

  useEffect(() => {
    let canceled = false
    setIndex(0)
    setResults([])
    setMessage('')
    setBusy(!!target)
    if (!target) return

    async function find() {
      const hits: SearchHit[] = []
      let skipped = 0, scans = 0
      let published = 0, lastUpdate = 0
      for (let page = 1; page <= paper.pdf.numPages && hits.length < maxHits; page++) {
        if (canceled) return
        const content = await paper.pdf.getPage(page).then(p => p.getTextContent()).catch(() => null)
        if (canceled) return
        if (!content) { skipped++; continue }
        const runs = content.items.filter(item => 'str' in item)
        const recognized = ocr.get(page)
        if (!recognized?.length && !runs.some(run => run.str.trim())) scans++
        hits.push(...searchPage(page, runs, target, maxHits - hits.length))
        if (recognized?.length) {
          const lines = recognized.map(line => ({ str: line.text, hasEOL: true }))
          hits.push(...searchPage(page, lines, target, maxHits - hits.length, runs.length))
        }
        // Let the reader use the first results while a long PDF is still being searched.
        if (hits.length !== published && (!published || performance.now() - lastUpdate > 150)) {
          setResults(hits.slice())
          published = hits.length
          lastUpdate = performance.now()
        }
      }
      if (canceled) return
      if (hits.length !== published) setResults(hits)
      if (skipped) setMessage('Some pages could not be searched.')
      else if (!hits.length && scans) setMessage('Use OCR to search scanned pages.')
      setBusy(false)
    }
    const timer = window.setTimeout(() => void find(), 150)
    return () => { canceled = true; clearTimeout(timer) }
  }, [paper, target, ocr])

  useEffect(() => {
    onChange(active ? { active, pages } : null)
  }, [active, pages, onChange])
  useEffect(() => {
    const row = currentRow.current
    const list = row?.closest('ol')
    if (!row || !list) return
    const box = row.getBoundingClientRect()
    const view = list.getBoundingClientRect()
    if (box.top < view.top) list.scrollTop += box.top - view.top
    else if (box.bottom > view.bottom) list.scrollTop += box.bottom - view.bottom
  }, [active, expanded])

  function choose(next: number) {
    if (!active) return
    // Selecting the same row after scrolling away should reveal it again.
    if (index === next) setResults(results.with(next, { ...active }))
    else setIndex(next)
  }

  function step(direction: number) {
    if (results.length) choose((index + direction + results.length) % results.length)
  }

  return <div className="find-bar" role="search" aria-label="Find in PDF">
    <div className="find-controls">
      <div className="find-field">
        <Search size={16} aria-hidden="true"/>
        <input aria-label="Find text" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          placeholder="Find in this PDF" enterKeyHint="search" value={query}
          onChange={e => { setQuery(e.target.value); setExpanded(true) }}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            step(e.shiftKey ? -1 : 1)
          }}/>
        <span role="status" aria-atomic="true">
          {busy && <LoaderCircle className="spin" size={14} aria-label="Searching"/>}
          {active ? (index + 1) + ' / ' + results.length + (results.length === maxHits ? '+' : '') :
            target && !busy ? 'No results' : ''}
        </span>
      </div>
      <IconButton label="Previous match" title="Previous match (Shift + Enter)" disabled={!active} onClick={() => step(-1)}><ChevronUp/></IconButton>
      <IconButton label="Next match" title="Next match (Enter)" disabled={!active} onClick={() => step(1)}><ChevronDown/></IconButton>
      <IconButton label={expanded ? 'Hide results' : 'Show results'} className="find-toggle" disabled={!active}
        aria-expanded={!!active && expanded} onClick={() => setExpanded(!expanded)}><List/><span>Results</span></IconButton>
      <IconButton label="Close search" title="Close search (Esc)" onClick={close}><X/></IconButton>
    </div>
    {message && <p className="find-message" role="status">{message}</p>}
    {active && expanded && <ol className="find-results" role="list" aria-label="Search results">
      {results.map((hit, i) => <li key={i}>
        <button ref={i === index ? currentRow : null} aria-current={i === index ? 'true' : undefined}
          onClick={() => { choose(i); setExpanded(false) }}>
          <span className="find-page">Page {hit.page}</span>
          <span className="find-preview" dir="auto">{hit.before}<mark>{hit.text}</mark>{hit.after}</span>
        </button>
      </li>)}
    </ol>}
  </div>
}
