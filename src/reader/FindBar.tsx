import { useEffect, useState } from 'react'
import { ChevronUp, ChevronDown, LoaderCircle, Search, X } from 'lucide-react'
import { IconButton } from '../components/Controls.tsx'
import type { Paper } from './pdf.ts'
import type { OcrPages } from '../ocr/model.ts'

export interface Match {
  page: number
  first: number
  last: number
  start: number
  end: number
}

interface FindProps {
  paper: Paper
  ocr: OcrPages
  onMatch: (match: Match | null) => void
  close: () => void
}

export function FindBar({ paper, ocr, onMatch, close }: FindProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Match[]>([])
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let canceled = false
    const target = query.trim().toLowerCase()
    setIndex(0)
    setResults([])
    setFailed(false)
    setBusy(!!target)
    if (!target) return
    async function find() {
      const hits: Match[] = []
      for (let page = 1; page <= paper.pdf.numPages && hits.length < 1000; page++) {
        if (canceled) return
        const content = await (await paper.pdf.getPage(page)).getTextContent()
        let line = ''
        const offsets: number[] = []
        for (const item of content.items) {
          if (!('str' in item)) continue
          offsets.push(line.length)
          line += item.str.toLowerCase() + (item.hasEOL ? ' ' : '')
        }
        for (const item of ocr.get(page) ?? []) {
          if (line && !line.endsWith(' ')) line += ' '
          offsets.push(line.length)
          line += item.text.toLowerCase() + ' '
        }
        let pos = line.indexOf(target)
        while (pos >= 0 && hits.length < 1000) {
          const first = offsets.findLastIndex(o => o <= pos)
          const last = offsets.findLastIndex(o => o < pos + target.length)
          hits.push({ page, first, last, start: pos - offsets[first]!, end: pos + target.length - offsets[last]! })
          pos = line.indexOf(target, pos + target.length)
        }
      }
      if (!canceled) setResults(hits)
    }
    const timer = setTimeout(() => { void find().catch(() => { if (!canceled) setFailed(true) }).finally(() => { if (!canceled) setBusy(false) }) }, 220)
    return () => { canceled = true; clearTimeout(timer) }
  }, [paper, query, ocr])
  useEffect(() => { onMatch(results[index] ?? null) }, [results, index, onMatch])
  const step = (n: number) => { if (results.length) setIndex(i => (i + n + results.length) % results.length) }
  return <div className="find-bar">
    <Search size={16}/>
    <input aria-label="Find text" autoFocus placeholder="Find in paper" value={query}
      onChange={e => setQuery(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') step(e.shiftKey ? -1 : 1) }} />
    <span role="status">{busy ? <LoaderCircle className="spin" size={14}/> : failed ? 'Search failed' : query.trim() ?
      (results.length ? (index + 1) + ' / ' + results.length + (results.length === 1000 ? '+' : '') : 'No results') : ''}</span>
    <IconButton label="Previous match" disabled={!results.length} onClick={() => step(-1)}><ChevronUp/></IconButton>
    <IconButton label="Next match" disabled={!results.length} onClick={() => step(1)}><ChevronDown/></IconButton>
    <IconButton label="Close search" onClick={close}><X/></IconButton>
  </div>
}
