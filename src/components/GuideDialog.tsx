import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, ChartColumn, Clock3, Compass, Layers, ListChecks, ScanLine, TextSelect, X } from 'lucide-react'
import { goals, guideFor, guideIds, recommend, type Goal, type GuideId, type Reading, type TimeBudget } from '../reader/guides.ts'
import { IconButton } from './Controls.tsx'

const icons = {
  screen: ScanLine, passes: Layers, figures: ChartColumn, methods: ListChecks, review: BookOpen, lines: TextSelect,
}

interface GuideDialogProps {
  reading?: Reading
  choose: (id: GuideId | null) => void
  close: () => void
}

export function GuideDialog({ reading, choose, close }: GuideDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [goal, setGoal] = useState<Goal>('overview')
  const [time, setTime] = useState<TimeBudget>('5')
  const [override, setOverride] = useState<GuideId | null>(reading?.active ?? null)
  const suggestion = recommend(goal, time)
  const selected = override ?? suggestion.id
  const saved = reading?.plans.find(plan => plan.id === selected)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])

  return <dialog ref={dialog} className="settings-dialog guide-dialog" aria-labelledby="guide-title"
    onCancel={close} onClick={event => { if (event.target === dialog.current) close() }}>
    <div className="guide-picker">
      <div className="dialog-heading">
        <div className="dialog-icon"><Compass size={21}/></div>
        <h2 id="guide-title">Choose a reading guide</h2>
        <IconButton label="Close reading guides" onClick={close}><X/></IconButton>
      </div>
      <div className="guide-choices">
        <div className="guide-filters">
          <label className="field">Reading goal
            <select value={goal} onChange={e => { setGoal(e.target.value as Goal); setOverride(null) }}>
              {Object.entries(goals).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="field">Time available
            <select value={time} onChange={e => { setTime(e.target.value as TimeBudget); setOverride(null) }}>
              <option value="5">5 minutes</option><option value="15">15 minutes</option>
              <option value="30">30+ minutes</option><option value="any">At my pace</option>
            </select>
          </label>
        </div>
        <p className="guide-suggestion" aria-live="polite">
          <strong>Try {guideFor(suggestion.id).title}.</strong> {suggestion.reason}
        </p>
        <div className="guide-grid" role="radiogroup" aria-label="Reading guides">
          {guideIds.map(id => {
            const guide = guideFor(id)
            const progress = reading?.plans.find(p => p.id === id)
            const Icon = icons[id]
            return <label key={id} className="guide-option">
              <span className="guide-name">
                <Icon size={18}/><strong>{guide.title}</strong>
                {suggestion.id === id && <small>Suggested</small>}
                <input type="radio" name="guide" value={id} aria-label={guide.title}
                  checked={id === selected} onChange={() => setOverride(id)}/>
              </span>
              <span className="guide-description">{guide.summary}</span>
              <span className="guide-meta">
                <Clock3 size={13}/>{guide.time}
                <span>·</span>
                {progress ? <b>{progress.finished ? 'Complete' : progress.line ? 'Page ' + progress.line.page :
                  'Step ' + (progress.step + 1) + ' of ' + guide.steps.length}</b> : id === 'lines' ? 'Continuous' : guide.steps.length + ' steps'}
              </span>
            </label>
          })}
        </div>
      </div>
      <footer>
        <button className="text-button" onClick={() => choose(null)}>Read freely</button>
        <button className="button primary" onClick={() => choose(selected)}>
          {saved ? saved.finished ? 'View summary' : 'Resume guide' : 'Start guide'}<ArrowRight/>
        </button>
      </footer>
    </div>
  </dialog>
}
