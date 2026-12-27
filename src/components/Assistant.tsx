import { useEffect, useRef, useState } from 'react'
import {
  AlignLeft, ArrowUp, Bookmark, BookOpen, Check, ChevronDown, Copy, Download, Ellipsis,
  Globe2, Highlighter, KeyRound, Lightbulb, LoaderCircle, PanelRightClose, RefreshCw,
  Sparkles, Trash2, X,
} from 'lucide-react'
import { colors, orderNotes, toMarkdown, type MarkColor, type Note } from '../reader/annotations.ts'
import { download } from '../reader/pdf.ts'
import type { RequestState } from '../reader/useNotebook.ts'
import { languages, maxQuestion, type Settings } from '../shared/contracts.ts'
import { IconButton, Palette, Switch } from './Controls.tsx'

interface AssistantProps {
  notes: Note[]
  name: string
  note?: Note
  state?: RequestState
  tab: 'explain' | 'highlights'
  settings: Settings
  setTab: (t: 'explain' | 'highlights') => void
  close: () => void
  choose: (note: Note) => void
  changeColor: (color: MarkColor) => void
  remove: () => void
  ask: (question?: string) => void
  stop: () => void
  update: (value: Settings) => void
  configure: () => void
  message: (text: string) => void
}

const examples: Record<string, string> = {
  'example-1': 'Three 20-minute study sessions on different days can help you recall more than one 60-minute session the night before a test.',
  'example-2': 'Try recalling a new term the next day. If you remember after a little effort, the gap gave you a chance to practice retrieving it.',
  'example-3': 'You might review tomorrow for a quiz next week, but leave more time between reviews for a final exam in three months.',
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
  const [menu, setMenu] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(e: Event) { if (!box.current?.contains(e.target as Node)) setMenu(false) }
    function key(e: KeyboardEvent) { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [])

  return <div className="quote" data-color={note.color}>
    <div className="quote-bar">
      <span className="dot" />
      <strong>Selected text</strong>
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

function ExplainView(props: AssistantProps & { note: Note }) {
  const { note, state, ask, stop, settings, configure, message } = props
  const [question, setQuestion] = useState('')
  const thread = useRef<HTMLDivElement>(null)
  const hasKey = !!settings.key
  const example = note.source === 'Example' ? examples[note.id] : undefined
  useEffect(() => {
    if (note.followUps.length || state?.question) thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' })
  }, [note.followUps.length, state?.question, state?.error])

  return <>
    <div className="thread" ref={thread}>
      <Quote {...props} />
      {note.answer && <div className="response">
        <div className="response-bar">
          <Sparkles className="accent" size={19} strokeWidth={2}/>
          <h2>Explanation</h2>
          {example && <span className="sample-tag" title="A prewritten example. No provider was contacted.">Sample</span>}
          <div className="actions">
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
          'Add your provider’s API key to get an explanation. Your highlight is saved in this browser.'}</p>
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

function Highlights({ notes, name, choose }: Pick<AssistantProps, 'notes' | 'name' | 'choose'>) {
  return <>
    <div className="highlights-list">
      {orderNotes(notes).map(note =>
        <button key={note.id} onClick={() => choose(note)} className="highlight-item" data-color={note.color}>
          <div><span className="dot"/>Page {note.page}<span>{colors[note.color]}</span></div>
          <p>{note.text}</p>
          {note.answer && <small><Sparkles size={13}/>{note.source === 'Example' ? 'Sample explanation' : 'Explanation saved'}</small>}
        </button>
      )}
    </div>
    <div className="export">
      <button className="button secondary" onClick={() => download(new Blob([toMarkdown(name, notes)], { type: 'text/markdown;charset=utf-8' }), name.replace(/\.pdf$/i, '') + ' - Highlights.md')}>
        <Download/>Export highlights
      </button>
    </div>
  </>
}

export function Assistant(props: AssistantProps) {
  const { notes, note, settings, tab, setTab, close } = props
  return <aside aria-label="Reading assistant" className="assistant">
    <div className="panel-head">
      <div className="tabs" role="tablist" aria-label="Assistant view">
        <button role="tab" aria-selected={tab === 'explain'} onClick={() => setTab('explain')}><Sparkles/>Explain</button>
        <button role="tab" aria-selected={tab === 'highlights'} onClick={() => setTab('highlights')}><Bookmark/>Highlights<span>{notes.length}</span></button>
      </div>
      <IconButton label="Close assistant" onClick={close}><PanelRightClose/></IconButton>
    </div>
    <div role="tabpanel" className="panel-body">
      {tab === 'explain' && note ? <ExplainView key={note.id} {...props} note={note} />
        : tab === 'highlights' && notes.length > 0 ? <Highlights {...props} />
        : <div className="empty-panel">
          <div><Highlighter size={26}/></div>
          <h2>{tab === 'explain' ? 'Highlight a passage' : 'No highlights yet'}</h2>
          <p>Drag across a line in the PDF to highlight it. {settings.key && settings.auto ? 'An explanation will appear here automatically.' : 'Your highlights stay in this browser.'}</p>
          {notes.length > 0 && <button className="text-button" onClick={() => setTab('highlights')}>Browse saved highlights</button>}
          {!settings.key && <button className="button secondary" onClick={props.configure}><KeyRound/>Set up AI</button>}
        </div>}
    </div>
  </aside>
}
