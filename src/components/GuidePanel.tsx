import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronRight, Clock3, Compass, Download, Link2, Pause, Search, X } from 'lucide-react'
import { orderNotes, type Note } from '../reader/annotations.ts'
import { answerFor, decisions, editAnswer, guideFor, sections, type GuideStep, type Progress } from '../reader/guides.ts'
import { locateSections, type SectionMap } from '../reader/readingLines.ts'
import { exportMarkdown } from '../reader/exports.ts'
import type { Paper } from '../reader/pdf.ts'
import type { OcrPages } from '../ocr/model.ts'
import type { NotebookProps } from './NotebookPanel.tsx'
import { IconButton } from './Controls.tsx'

export function useSectionIndex(paper: Paper, active: boolean, ocr: OcrPages) {
  const [found, setFound] = useState<SectionMap>({})
  const [ready, setReady] = useState(false)
  useEffect(() => {
    setReady(false)
    setFound({})
  }, [ocr])
  useEffect(() => {
    if (!active || ready) return
    const controller = new AbortController()
    void locateSections(paper.pdf, controller.signal, setFound, ocr).finally(() => {
      if (!controller.signal.aborted) setReady(true)
    })
    return () => controller.abort()
  }, [paper, active, ready, ocr])
  return { found, ready }
}

export interface GuideControls {
  plan: Progress
  index: ReturnType<typeof useSectionIndex>
  change: (patch: Partial<Omit<Progress, 'id'>>) => void
  jump: (page: number, fraction?: number) => void
  search: () => void
  pause: () => void
}

export function GuideStrip({ guide, open, show, choose }: {
  guide: GuideControls, open: boolean, show: () => void, choose: () => void
}) {
  const { plan } = guide
  const template = guideFor(plan.id)
  return <div className="guide-strip">
    <button onClick={open ? choose : show} aria-label={open ? 'Change guide' : 'Back to guide'}
      title={open ? 'Change guide' : 'Back to guide'}>
      <Compass size={17}/><strong>{template.title}</strong>
      <span>{plan.finished ? 'Complete' : plan.line ? 'Page ' + plan.line.page :
        'Step ' + (plan.step + 1) + ' of ' + template.steps.length}</span>
      <ChevronRight size={15}/>
    </button>
    <IconButton label="Pause guide" onClick={guide.pause}><Pause/></IconButton>
  </div>
}

function SectionLinks({ step, guide }: { step: GuideStep, guide: GuideControls }) {
  if (!step.targets.length) return null
  const links = step.targets.flatMap(target => {
    const matches = guide.index.found[target] ?? []
    const label = sections[target]
    // Retain one shortcut per page, with several options for figures or tables.
    const seen = new Set<number>()
    return matches.filter(({ page }) => {
      if (seen.has(page)) return false
      seen.add(page)
      return true
    }).slice(0, target === 'figures' ? 4 : 1).map(spot => ({ ...spot, label }))
  })
  return <div className="guide-links">
    {links.map(({ label, page, fraction }) =>
      <button key={label + page} onClick={() => guide.jump(page, fraction)}>
        {label} · p. {page}<ArrowUpRight size={14}/>
      </button>)}
    {!links.length && (guide.index.ready ?
      <><p>No matching section heading found. Look for {step.targets.map(t => sections[t]).join(' or ')}.</p>
        <button onClick={guide.search}><Search size={14}/>Search the paper</button></>
      : <p role="status">Looking for section headings…</p>)}
  </div>
}

function Evidence({ notes, links, jump, unlink }: {
  notes: Note[], links: string[], jump: GuideControls['jump'], unlink?: (id: string) => void
}) {
  return links.map(id => {
    const note = notes.find(n => n.id === id)
    if (!note) return null
    return <div className="guide-evidence" key={id} data-color={note.color}>
      <button title="Jump to evidence" onClick={() => jump(note.page, note.rects[0]!.y)}>
        <strong>Page {note.page}</strong><span>{note.text}</span>
      </button>
      {unlink && <IconButton label="Unlink highlight" onClick={() => unlink(id)}><X/></IconButton>}
    </div>
  })
}

type PanelProps = Pick<NotebookProps, 'paper' | 'data' | 'status'> & { guide: GuideControls }

function GuideSummary({ paper, data, guide }: PanelProps) {
  const { plan, change, pause } = guide
  const template = guideFor(plan.id)
  return <div className="guide-body guide-summary">
    <h2><Check size={21}/>Guide complete</h2>
    {plan.decision && <div className="summary-decision">Screening decision <strong>{plan.decision}</strong></div>}
    <p>Review your answers and check the passages you marked. You can return to any step.</p>
    {template.steps.map((step, index) => {
      const answer = plan.answers.find(a => a.step === index)
      return <section key={step.title}>
        <button onClick={() => change({ step: index, finished: false })}>{index + 1}. {step.title}<ChevronRight size={15}/></button>
        <p>{answer?.text.trim() || step.ask}</p>
        <Evidence notes={data.notes} links={answer?.evidence ?? []} jump={guide.jump}/>
      </section>
    })}
    <button className="button primary" onClick={() => exportMarkdown(paper.name, data)}><Download/>Export reading notes</button>
    <div className="summary-actions">
      <button className="text-button" onClick={() => change({ step: 0, finished: false })}>Review steps</button>
      <button className="text-button" onClick={pause}>Read freely</button>
    </div>
  </div>
}

export function GuidePanel(props: PanelProps) {
  const { guide, data: { notes, active }, status } = props
  const { plan, change } = guide
  if (plan.finished) return <GuideSummary {...props}/>
  const template = guideFor(plan.id)
  const step = template.steps[plan.step]!
  const answer = answerFor(plan)
  const available = orderNotes(notes).filter(n => !answer.evidence.includes(n.id))
  const current = available.find(n => n.id === active)
  const edit = (patch: Partial<typeof answer>) => change(editAnswer(plan, patch))
  const last = plan.step === template.steps.length - 1
  return <>
    <div className="guide-body" key={plan.id + plan.step}>
      {template.steps.length > 1 && <div className="step-track" aria-label="Guide steps">
        {template.steps.map((item, i) => <button key={item.title} title={item.title}
          aria-label={'Go to step ' + (i + 1) + ', ' + item.title}
          aria-current={i === plan.step ? 'step' : undefined}
          className={i <= plan.step ? 'reached' : ''} onClick={() => change({ step: i })}/>)}
      </div>}
      <div className="step-title">
        <h2 aria-live="polite">{step.title}</h2>
        {step.pace && <span title="Suggested time"><Clock3 size={13}/>{step.pace}</span>}
      </div>
      <p>{step.action}</p>
      <SectionLinks step={step} guide={guide}/>
      <div className="guide-prompt">
        <label htmlFor="reflection">{step.ask}</label>
        {plan.id === 'screen' && last && <div className="screening-decisions" role="group" aria-label="Screening decision">
          {decisions.map(decision => <button key={decision} aria-pressed={plan.decision === decision}
            onClick={() => change({ decision: decision === plan.decision ? undefined : decision })}>{decision}</button>)}
        </div>}
        <textarea id="reflection" aria-label="My reflection" value={answer.text} rows={4} maxLength={10000}
          placeholder="Write a thought in your own words (optional)…" onChange={e => edit({ text: e.target.value })}/>
        <small>{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved locally · Never sent to AI' : 'Changes not saved'}</small>
      </div>
      <div className="evidence-block">
        <h3><Link2 size={16}/>Supporting highlights</h3>
        <Evidence notes={notes} links={answer.evidence} jump={guide.jump}
          unlink={id => edit({ evidence: answer.evidence.filter(link => link !== id) })}/>
        {!notes.length && <p>Highlight a passage in the paper, then return here to attach it to this step.</p>}
        {available.length > 0 && <select aria-label="Attach highlight" value=""
          onChange={e => edit({ evidence: [...answer.evidence, e.target.value] })}>
          <option value="" disabled>Attach a highlight…</option>
          {(current ? [current, ...available.filter(n => n.id !== active)] : available).map(n =>
            <option key={n.id} value={n.id}>p. {n.page} · {n.text.slice(0, 75)}{n.text.length > 75 ? '…' : ''}</option>)}
        </select>}
      </div>
    </div>
    <div className="guide-nav">
      {plan.step > 0 && <button className="text-button" onClick={() => change({ step: plan.step - 1 })}
        aria-label="Previous step"><ArrowLeft size={15}/>Back</button>}
      <button className="button primary" onClick={() => change(last ? { finished: true } : { step: plan.step + 1 })}>
        {last ? <>Finish guide<Check/></> : <>Next step<ArrowRight/></>}
      </button>
    </div>
  </>
}
