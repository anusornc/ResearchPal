import { storagePlace } from '../shared/platform.ts'
import { useEffect, useRef, useState } from 'react'
import {
  AlignLeft, ArrowUp, Bookmark, BookOpen, Check, ChevronDown, Compass, Copy, Ellipsis,
  Globe2, Highlighter, KeyRound, Lightbulb, Link2, LoaderCircle, PanelRightClose, Pencil, RefreshCw,
  Sparkles, Trash2, Volume2, X,
} from 'lucide-react'
import { exampleFor, type MarkColor, type Note } from '../reader/annotations.ts'
import { answerFor, editAnswer } from '../reader/guides.ts'
import { NotebookPanel, type NotebookProps } from './NotebookPanel.tsx'
import { GuidePanel, GuideStrip, type GuideControls } from './GuidePanel.tsx'
import { usePopup } from './usePopup.ts'
import type { RequestState } from '../reader/useNotebook.ts'
import { languages, maxQuestion, type Settings } from '../shared/contracts.ts'
import { IconButton, Palette, Switch } from './Controls.tsx'

export type AssistantTab = 'explain' | 'highlights' | 'bookmarks' | 'guide'
interface AssistantProps extends NotebookProps {
  listenToAnswer: () => void
  guide?: GuideControls
  showGuides: () => void
  editMemo: (text: string) => void
  note?: Note
  state?: RequestState
  tab: AssistantTab
  settings: Settings
  setTab: (t: AssistantTab) => void
  close: () => void
  changeColor: (color: MarkColor) => void
  remove: () => void
  ask: (question?: string) => void
  stop: () => void
  update: (value: Settings) => void
  configure: () => void
}

function CopyButton({ text, message }: { text: string, message: AssistantProps['message'] }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  return <IconButton label={copied ? 'Copied' : 'Copy explanation'} onClick={() => {
    void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => message('Clipboard unavailable. Select and copy the text manually.'))
  }}>{copied ? <Check/> : <Copy/>}</IconButton>
}

function Quote({ note, choose, changeColor, remove, message }: Pick<AssistantProps, 'choose' | 'changeColor' | 'remove' | 'message'> & { note: Note }) {
  const { open: menu, setOpen: setMenu, menu: box } = usePopup()

  return <div className="quote" data-color={note.color}>
    <div className="quote-bar">
      <span className="dot" />
      <strong>{note.ocr ? 'OCR text' : 'Selected text'}</strong>
      <span className="meta-dot">·</span>
      <button className="page-link" title="Jump to highlight" onClick={() => choose(note)}>Page {note.page}</button>
      <div className="actions" ref={box}>
        <IconButton label="Highlight options" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis/></IconButton>
        {menu && <div className="popup note-menu">
          <Palette value={note.color} onChange={value => { changeColor(value); setMenu(false) }}/>
          <button onClick={() => {
            setMenu(false)
            void navigator.clipboard.writeText(note.text).then(() => message('Passage copied.')).catch(() => message('Clipboard unavailable.'))
          }}><Copy/>Copy passage</button>
          <button className="danger" onClick={() => { setMenu(false); remove() }}><Trash2/>Delete highlight</button>
        </div>}
      </div>
    </div>
    <blockquote>{note.text}</blockquote>
  </div>
}

function PersonalNote({ note, editMemo, status }: AssistantProps & { note: Note }) {
  const [editing, setEditing] = useState(false)
  if (editing) return <div className="personal-note">
    <label htmlFor="personal-memo"><Pencil size={13}/>My note</label>
    <textarea id="personal-memo" value={note.memo ?? ''} rows={3} maxLength={10000} autoFocus
      placeholder="Add a thought, question or connection…" onChange={e => editMemo(e.target.value)}
      onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) setEditing(false) }}/>
    <div className="memo-actions">
      <span>{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved locally · Never sent to AI' : 'Not saved'}</span>
      <button className="text-button" onClick={() => setEditing(false)}>Done</button>
    </div>
  </div>
  return <div className="personal-note">
    <button className="text-button" aria-label={note.memo?.trim() ? 'Edit note' : 'Add note'}
      onClick={() => setEditing(true)}><Pencil size={13}/>{note.memo?.trim() ? 'My note' : 'Add note'}</button>
    {note.memo?.trim() && <p>{note.memo}</p>}
  </div>
}

function ExplainView(props: AssistantProps & { note: Note }) {
  const { note, state, ask, stop, settings, configure, message } = props
  const [question, setQuestion] = useState('')
  const thread = useRef<HTMLDivElement>(null)
  const hasKey = !!settings.key
  const example = exampleFor(note)
  const guide = props.guide
  const answer = guide && answerFor(guide.plan)
  const replyCount = useRef(note.followUps.length)
  useEffect(() => {
    if (note.followUps.length > replyCount.current || state?.question) thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' })
    replyCount.current = note.followUps.length
  }, [note.followUps.length, state?.question, state?.error])

  return <>
    <div className="thread" ref={thread}>
      <Quote {...props} />
      {guide && answer && !guide.plan.finished && <button className="text-button attach-step" onClick={() => {
        if (!answer.evidence.includes(note.id)) {
          guide.change(editAnswer(guide.plan, { evidence: [...answer.evidence, note.id] }))
        }
        props.setTab('guide')
      }}><Link2 size={15}/>{answer.evidence.includes(note.id) ? 'View linked step' : 'Attach to this step'}</button>}
      <PersonalNote {...props}/>
      {note.answer && <div className="response">
        <div className="response-bar">
          <Sparkles className="accent" size={19} strokeWidth={2}/>
          <h2>Explanation</h2>
          {example && <span className="sample-tag" title="A prewritten example. No provider was contacted.">Sample</span>}
          <div className="actions">
            <IconButton label="Listen to explanation" onClick={props.listenToAnswer}><Volume2/></IconButton>
            {hasKey && <IconButton label="Regenerate explanation" disabled={state?.loading} onClick={() => ask()}><RefreshCw/></IconButton>}
            <CopyButton text={note.answer + (example ? '\n\n' + example : '')} message={message}/>
          </div>
        </div>
        <p className="answer">{note.answer}</p>
        {example && <section className="worked-example">
          <h3><Lightbulb size={17}/>For example</h3>
          <p>{example}</p>
        </section>}
        {!example && <div className="provider-caption">{note.source}</div>}
      </div>}
      {!note.answer && !state?.loading && !state?.error && <div className="setup">
        <Sparkles size={25} />
        <h2>{hasKey ? 'Ready to explain' : 'Explain this highlight'}</h2>
        <p>{hasKey ? 'Send the selected passage to your provider for a plain-language explanation.' :
          'Add your provider’s API key to get an explanation. You can also keep reading and add your own notes.'}</p>
        <button className="button primary" onClick={() => ask()}>{hasKey ? <Sparkles/> : <KeyRound/>}{hasKey ? 'Explain highlight' : 'Set up AI'}</button>
      </div>}
      {note.followUps.map((item, i) =>
        <div className="followup" key={i}>
          <p className="question">{item.question}</p>
          <p className="answer">{item.answer}</p>
          <div className="response-bar"><span className="provider-caption">{item.source}</span><div className="actions"><CopyButton text={item.answer} message={message} /></div></div>
        </div>)}
      {state?.question && <p className="question">{state.question}</p>}
      <div role="status" aria-live="polite">
        {state?.loading && <div className="pending"><LoaderCircle className="spin" size={18}/>Explaining passage…<IconButton label="Stop explanation" onClick={stop}><X/></IconButton></div>}
        {state?.error && <div className="request-error"><p>{state.error}</p>
          <button onClick={() => ask(state.question)}><RefreshCw size={14}/>Try again</button><button onClick={configure}>AI settings</button>
        </div>}
      </div>
      {note.answer && !state?.loading && <div className="suggestions">
        <button onClick={() => ask('Explain this passage in simpler terms.')}><AlignLeft/>Simplify</button>
        <button onClick={() => ask('Go deeper into the reasoning behind this passage and its limitations.')}><BookOpen/>Go deeper</button>
      </div>}
    </div>
    <div className="composer">
      <form onSubmit={e => {
        e.preventDefault()
        if (!state?.loading && question.trim()) {
          ask(question.trim())
          if (hasKey) setQuestion('')
        }
      }}>
        <input aria-label="Ask a follow-up" placeholder="Ask a follow-up…" value={question} maxLength={maxQuestion}
          onChange={e => setQuestion(e.target.value)} autoComplete="off"/>
        <IconButton label="Send question" type="submit" disabled={!question.trim() || state?.loading}><ArrowUp size={18}/></IconButton>
      </form>
      <div className="preferences">
        <div className="auto-control">
          <Switch label="Auto-explain" checked={settings.auto} onChange={auto => props.update({ ...settings, auto })} />
          <span>Auto-explain</span>
        </div>
        <label className="language"><Globe2 size={14}/>{settings.language === 'Same as passage' ? 'Auto' : settings.language}<ChevronDown size={13}/>
          <select aria-label="Explanation language" value={settings.language} onChange={e => props.update({ ...settings, language: e.target.value as Settings['language'] })}>
            {languages.map(lang => <option key={lang}>{lang}</option>)}
          </select>
        </label>
      </div>
    </div>
  </>
}

export function Assistant(props: AssistantProps) {
  const { data: { notes, bookmarks }, note, settings, tab, setTab, close } = props
  return <aside aria-label="Reading assistant" className="assistant">
    <div className="panel-head">
      <div className="tabs" role="tablist" aria-label="Assistant view">
        <button role="tab" aria-selected={tab === 'explain'} onClick={() => setTab('explain')}><Sparkles/>Explain</button>
        <button role="tab" aria-selected={tab === 'highlights'} onClick={() => setTab('highlights')}><Highlighter/>Highlights<span>{notes.length}</span></button>
        <button role="tab" aria-selected={tab === 'bookmarks'} onClick={() => setTab('bookmarks')}><Bookmark/>Bookmarks{bookmarks.length > 0 && <span>{bookmarks.length}</span>}</button>
      </div>
      <IconButton label="Close assistant" onClick={close}><PanelRightClose/></IconButton>
    </div>
    {props.guide && <GuideStrip guide={props.guide} open={tab === 'guide'} show={() => setTab('guide')} choose={props.showGuides}/>}
    <div role="tabpanel" className="panel-body">
      {tab === 'guide' && props.guide ? <GuidePanel {...props} guide={props.guide}/>
        : tab === 'explain' && note ? <ExplainView key={note.id} {...props} note={note} />
        : tab === 'highlights' || tab === 'bookmarks' ? <NotebookPanel {...props} view={tab} />
        : <div className="empty-panel">
          <div><Highlighter size={26}/></div>
          <h2>Highlight a passage</h2>
          <p>Drag across a line in the PDF to highlight it. {settings.key && settings.auto ? 'An explanation will appear here automatically.' : 'Your highlights stay in ' + storagePlace + '.'}</p>
          {notes.length > 0 && <button className="text-button" onClick={() => setTab('highlights')}>Browse saved highlights</button>}
          {!props.guide && <button className="text-button" onClick={props.showGuides}><Compass size={16}/>Choose a reading guide</button>}
          {!settings.key && <button className="button secondary" onClick={props.configure}><KeyRound/>Set up AI</button>}
        </div>}
    </div>
  </aside>
}
