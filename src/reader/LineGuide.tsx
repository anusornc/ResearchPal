import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Highlighter, X } from 'lucide-react'
import { IconButton } from '../components/Controls.tsx'
import type { Paper } from './pdf.ts'
import type { LineCursor } from './guides.ts'
import { pageLines } from './readingLines.ts'
import type { OcrLine, OcrPages } from '../ocr/model.ts'

type Lines = Awaited<ReturnType<typeof pageLines>>
type PageLines = { page: number, lines: Lines, recognized?: OcrLine[] }

export function useLineGuide(paper: Paper, cursor: LineCursor | undefined, move: (cursor: LineCursor) => void, ocr: OcrPages) {
  const [result, setResult] = useState<PageLines>()
  const request = useRef(0)
  const page = cursor?.page
  const recognized = page ? ocr.get(page) : undefined
  const lines = page && result?.page === page && result.recognized === recognized ? result.lines : undefined
  const index = cursor ? Math.min(cursor.index, Math.max(0, (lines?.length ?? 1) - 1)) : 0
  const line = lines?.[index]

  useEffect(() => {
    if (page && !lines) {
      const id = ++request.current
      void pageLines(paper.pdf, page, recognized).catch(() => []).then(items => {
        if (request.current === id) setResult({ page, lines: items, recognized })
      })
    }
    return () => { request.current++ }
  }, [paper, page, lines, recognized])
  useEffect(() => {
    if (cursor && lines && cursor.index !== index) move({ page: cursor.page, index })
  }, [cursor, lines, index, move])

  // The reading guide stores just a page and a line number in the notebook.
  async function navigate(target: number, locate: (items: Lines) => number) {
    if (!cursor || target < 1 || target > paper.pdf.numPages) return
    const id = ++request.current
    const nextText = ocr.get(target)
    const items = target === page && lines ? lines : await pageLines(paper.pdf, target, nextText).catch(() => [])
    if (request.current !== id) return
    const next = Math.max(0, locate(items))
    setResult({ page: target, lines: items, recognized: nextText })
    move({ page: target, index: next })
  }

  const canBack = !!lines && (index > 0 || page! > 1)
  const canForward = !!lines && (index < lines.length - 1 || page! < paper.pdf.numPages)
  function step(direction: 1 | -1) {
    if (!page || !lines || !(direction === 1 ? canForward : canBack)) return
    if (index + direction < 0) void navigate(page - 1, items => items.length - 1)
    else if (index + direction >= lines.length) void navigate(page + 1, () => 0)
    else {
      request.current++
      move({ page, index: index + direction })
    }
  }

  return {
    line, page, index, count: lines?.length, step, canForward, canBack,
    readAt(target: number, run: number) {
      void navigate(target, items => items.findIndex(item => item.first <= run && item.last >= run))
    },
    startPage(target: number, fraction: number) {
      void navigate(target, items => fraction ? items.reduce((closest, item, i) =>
        Math.abs(item.fraction - fraction) < Math.abs(items[closest]!.fraction - fraction) ? i : closest, 0) : 0)
    },
  }
}

export function LineTools({ guide, highlight, pause }: {
  guide: ReturnType<typeof useLineGuide>, highlight: () => void, pause: () => void
}) {
  const { count, index, line, page, step, canBack, canForward } = guide
  return <div className="line-tools" role="group" aria-label="Line by line">
    <IconButton label="Previous line" title="Previous line (K)" aria-keyshortcuts="K"
      disabled={!canBack} onClick={() => step(-1)}><ChevronUp/></IconButton>
    <IconButton label="Next line" title="Next line (J)" aria-keyshortcuts="J"
      disabled={!canForward} onClick={() => step(1)}><ChevronDown/></IconButton>
    <div className="line-position" aria-live="polite" aria-atomic="true">
      <strong>{count === undefined ? 'Finding lines…' : !count ? 'No selectable lines' : 'Line ' + (index + 1) + ' of ' + count}</strong>
      <span>Page {page}</span>
    </div>
    {line && <p className="line-preview" key={page + '.' + index} aria-live="polite" title={line.text}>{line.text}</p>}
    <button className="text-button line-highlight" aria-label="Highlight line" title="Highlight line"
      onClick={highlight} disabled={!line}><Highlighter size={16}/><span>Highlight line</span></button>
    <IconButton label="Exit line mode" onClick={pause}><X/></IconButton>
  </div>
}
