import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Eye, EyeOff, Highlighter, LoaderCircle, ScanText, Sparkles, Volume2, X } from 'lucide-react'
import { providers, skimCategories, type Settings } from '../shared/contracts.ts'
import type { OcrPages } from '../ocr/model.ts'
import type { Paper } from '../reader/pdf.ts'
import { categoryColors, categoryNames, type SkimHighlight } from '../reader/aiGuide.ts'
import { prepareSkim, type SkimControls, type SkimPlan } from '../reader/useSkimming.ts'
import { IconButton } from './Controls.tsx'

interface ReviewProps {
  paper: Paper
  ocr: OcrPages
  current: number
  settings: Settings
  close: () => void
  recognize: (page: number) => void
  start: (plan: SkimPlan) => void
}

function pageLabel(from: number, to: number) {
  return from === to ? 'Page ' + from : 'Pages ' + from + '–' + to
}

export function AiGuideDialog({ paper, ocr, current, settings, close, recognize, start }: ReviewProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const count = paper.pdf.numPages
  const [scope, setScope] = useState('all')
  const [first, setFirst] = useState(String(current))
  const [last, setLast] = useState(String(count))
  const from = scope === 'all' ? 1 : scope === 'current' ? current : Number(first)
  const to = scope === 'all' ? count : scope === 'current' ? current : Number(last)
  const valid = Number.isInteger(from) && Number.isInteger(to) && from >= 1 && from <= to && to <= count
  const [plan, setPlan] = useState<SkimPlan>()
  const [page, setPage] = useState(from)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    setPlan(undefined)
    setFailed(false)
    if (!valid) return
    const controller = new AbortController()
    void prepareSkim(paper, ocr, from, to, controller.signal, setPage).then(result => {
      if (!controller.signal.aborted) setPlan(result)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [paper, ocr, valid, from, to])

  const ready = plan && plan.from === from && plan.to === to && valid
  const requests = ready ? plan.batches.length : 0
  const provider = providers[settings.provider].name
  return <dialog ref={dialog} className="settings-dialog ai-dialog" aria-labelledby="ai-guide-title"
    onCancel={close} onClick={event => { if (event.target === dialog.current) close() }}>
    <div>
      <div className="dialog-heading">
        <div className="dialog-icon"><Sparkles size={20}/></div>
        <h2 id="ai-guide-title">AI Guide</h2>
        <IconButton label="Close AI Guide" onClick={close}><X/></IconButton>
      </div>
      <div className="ai-review">
        <p>Let AI find the paper’s key points, highlight the original sentences and explain why they matter.</p>
        <div className="skim-key">
          {skimCategories.map(category => <span key={category} data-color={categoryColors[category]}><i/>{categoryNames[category]}</span>)}
        </div>
        <label className="field">Pages to skim
          <select value={scope} onChange={event => setScope(event.target.value)}>
            <option value="all">Entire paper · {count} {count === 1 ? 'page' : 'pages'}</option>
            <option value="current">Current page · {current}</option>
            <option value="range">Page range</option>
          </select>
        </label>
        {scope === 'range' && <div className="skim-range">
          <label className="field">First page<input type="number" min="1" max={count} value={first} onChange={e => setFirst(e.target.value)}/></label>
          <label className="field">Last page<input type="number" min="1" max={count} value={last} onChange={e => setLast(e.target.value)}/></label>
        </div>}
        <div className="skim-disclosure" role="status">
          <strong>{provider} · {settings.model} · {settings.language}</strong>
          {!valid ? <p>Choose a range between pages 1 and {count}.</p>
            : failed ? <p>Couldn’t read page {page}. Try a smaller range.</p>
            : !ready ? <p>Reading page {page} of {to} on this device…</p>
            : <>
              {requests > 0 && <p>Starting sends the extracted text and page numbers to {provider}. Your PDF file and notes stay here.</p>}
              {plan.skipped.length > 0 && <p>{plan.skipped.length === 1 ? 'Page ' + plan.skipped[0] + ' has' : plan.skipped.length + ' pages have'} no readable text.
                {' '}<button className="text-button" onClick={() => recognize(plan.skipped[0]!)}><ScanText size={14}/>Run OCR</button>
                {requests > 0 && ' or continue without them.'}</p>}
              {requests > 0 && <p>{plan.chars.toLocaleString()} characters · {requests} {requests === 1 ? 'request' : 'requests'} · Charges may apply</p>}
            </>}
        </div>
      </div>
      <footer>
        <button className="button secondary" onClick={close}>Cancel</button>
        <button className="button primary" disabled={!requests || !settings.key} onClick={() => { if (ready && requests) start(plan) }}>
          Start skimming<ArrowRight/>
        </button>
      </footer>
    </div>
  </dialog>
}

interface PanelProps {
  guide: SkimControls
  close: () => void
  review: () => void
  configure: () => void
  view: () => void
  save: (item: SkimHighlight) => void
  listen: (item: SkimHighlight) => void
}

export function SkimPanel({ guide, close, review, configure, view, save, listen }: PanelProps) {
  const { run, current, choose, enabled, visible, items, index, density } = guide
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = list.current
    const card = el?.querySelector<HTMLElement>('.skim-card.active')
    if (!card || !el) return
    const bounds = el.getBoundingClientRect(), box = card.getBoundingClientRect()
    if (box.top < bounds.top || box.bottom > bounds.bottom) el.scrollTop += box.top - bounds.top - 8
  }, [current?.id])
  if (!run) return null
  const { plan, completed, status, error } = run
  const busy = status === 'running'
  return <aside className="assistant skim-panel" aria-label="AI Guide">
    <div className="panel-head">
      <Sparkles size={18}/><h2>AI Guide</h2>
      {!busy && <button className="text-button" onClick={review}>Choose pages</button>}
      <IconButton label="Close AI Guide" onClick={close}><X/></IconButton>
    </div>
    <div className="skim-controls">
      <div className="skim-summary">
        <strong>{pageLabel(plan.from, plan.to)}</strong><span>{items.length} {items.length === 1 ? 'highlight' : 'highlights'}</span>
        <IconButton label={visible ? 'Hide skimming highlights' : 'Show skimming highlights'} aria-pressed={visible}
          onClick={() => guide.setVisible(!visible)}>{visible ? <Eye/> : <EyeOff/>}</IconButton>
      </div>
      <div className="skim-key" role="group" aria-label="Highlight categories">
        {skimCategories.map(category => <button key={category} data-color={categoryColors[category]}
          aria-pressed={enabled.includes(category)} onClick={() => guide.toggle(category)}>
          <i/>{categoryNames[category]}
        </button>)}
      </div>
      <div className="skim-options">
        <label>Highlights
          <select aria-label="Highlight density" value={density} onChange={e => guide.setDensity(Number(e.target.value))}>
            <option value={2}>Fewer</option><option value={4}>Standard</option><option value={6}>More</option>
          </select>
        </label>
        <label>Opacity · {guide.opacity}%
          <input type="range" aria-label="Highlight opacity" value={guide.opacity} min={10} max={90} step={1}
            onChange={e => guide.setOpacity(Number(e.target.value))}/>
        </label>
      </div>
      {busy && <div className="skim-status" role="status">
        <LoaderCircle size={16} className="spin"/>Skimming part {completed + 1} of {plan.batches.length}
        <button className="text-button" onClick={guide.stop}>Stop skimming</button>
      </div>}
      {(status === 'failed' || status === 'stopped') && <div className="skim-retry" role="alert">
        <p>{error ?? 'Skimming stopped.'} {completed} of {plan.batches.length} parts completed.</p>
        <button className="text-button" onClick={guide.resume}>{error ? 'Try again' : 'Resume skimming'}</button>
        {error && <button className="text-button" onClick={configure}>AI settings</button>}
      </div>}
    </div>
    {items.length > 0 && <div className="skim-nav">
      <IconButton label="Previous highlight" title="Previous highlight (K)" aria-keyshortcuts="K"
        disabled={index <= 0} onClick={() => guide.step(-1)}><ChevronLeft/></IconButton>
      <span aria-live="polite">{index + 1} of {items.length}</span>
      <IconButton label="Next highlight" title="Next highlight (J)" aria-keyshortcuts="J"
        disabled={index + 1 >= items.length} onClick={() => guide.step(1)}><ChevronRight/></IconButton>
      <button className="text-button" onClick={view}><BookOpen size={14}/>View in PDF</button>
    </div>}
    <div ref={list} className="skim-list">
      {!items.length && <p>{run.items.length ? !enabled.length ? 'Turn on a category to see its highlights.'
        : 'No highlights match these filters. Try another category or increase the number of highlights.' : busy
        ? 'Looking for the most important sentences…' : status === 'complete'
        ? 'The model found no key passages here. Try a different page range.' : 'No highlights yet.'}</p>}
      {items.map(item => <article key={item.id} className={'skim-card' + (item === current ? ' active' : '')}
        data-color={categoryColors[item.category]}>
        <button className="skim-quote" aria-current={item === current} onClick={() => choose(item)}>
          <span><i/>{categoryNames[item.category]}<small>Page {item.page}{item.ocr && ' · OCR'}</small></span>
          <q>{item.text}</q>
        </button>
        {item === current && <div className="skim-detail">
          <p>{item.explanation}</p>
          <div>
            <button className="text-button" onClick={() => save(item)}><Highlighter size={14}/>Save highlight</button>
            <IconButton label="Listen to explanation" onClick={() => listen(item)}><Volume2/></IconButton>
          </div>
        </div>}
      </article>)}
    </div>
  </aside>
}
