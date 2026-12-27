import { useCallback, useEffect, useRef, useState } from 'react'
import { FolderOpen, LoaderCircle, X } from 'lucide-react'
import { Assistant } from './components/Assistant.tsx'
import { Header } from './components/Header.tsx'
import { SettingsDialog } from './components/SettingsDialog.tsx'
import { IconButton } from './components/Controls.tsx'
import { Reader, type ReaderHandle } from './reader/Reader.tsx'
import { openPaper, type Paper } from './reader/pdf.ts'
import { useNotebook } from './reader/useNotebook.ts'
import { readPreferences, savePreferences } from './reader/storage.ts'
import type { Note } from './reader/annotations.ts'
import type { Settings } from './shared/contracts.ts'

interface WorkspaceProps {
  paper: Paper
  choose: () => void
  sample: () => void
  message: (text: string) => void
  settings: Settings
  setSettings: (s: Settings) => void
}

function Workspace({ paper, choose, sample, message, settings, setSettings }: WorkspaceProps) {
  const book = useNotebook(paper, message)
  const reader = useRef<ReaderHandle>(null)
  const [panel, setPanel] = useState(() => !matchMedia('(max-width: 860px)').matches)
  const [tab, setTab] = useState<'explain' | 'highlights'>('explain')
  const [focus, setFocus] = useState(false)
  const [dialog, setDialog] = useState<{ note?: Note, question?: string } | null>(null)
  const [deleted, setDeleted] = useState<Note | null>(null)
  useEffect(() => {
    if (!deleted) return
    const timer = setTimeout(() => setDeleted(null), 6500)
    return () => clearTimeout(timer)
  }, [deleted])

  useEffect(() => {
    const mq = matchMedia('(max-width: 860px)')
    const onChange = () => setPanel(!mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  function showNote(note: Note, jump = false) {
    book.setActive(note.id)
    setTab('explain')
    setPanel(true)
    if (jump) reader.current?.jump(note.page, note.rects[0]?.y)
    if (focus) setFocus(false)
  }

  function configure() {
    setDialog({})
  }
  function save(config: Settings) {
    setSettings(config)
    if (!savePreferences(config)) message('Preferences could not be saved in this browser.')
  }
  const selected = book.selected

  return <>
    {!focus && <Header paper={paper} choose={choose} sample={sample} configure={configure} connected={!!settings.key} />}
    <main className="workspace">
      <Reader ref={reader} paper={paper} notes={book.notes} active={selected?.id} panelOpen={panel && !focus}
        showPanel={() => setPanel(true)} focus={focus} toggleFocus={() => setFocus(!focus)}
        onSelect={(selection, color) => {
          book.highlight(selection, color, settings)
          setTab('explain')
          setPanel(true)
          if (focus) message('Highlight saved. Exit focus mode to view it.')
        }}
        onOpen={showNote} onMessage={message}
      />
      {panel && !focus && <>
        <button className="panel-scrim" aria-label="Return to PDF" onClick={() => setPanel(false)}/>
        <Assistant note={selected} notes={book.notes} name={paper.name} tab={tab} setTab={setTab} settings={settings}
          state={book.state} update={save} message={message} close={() => setPanel(false)}
          choose={note => showNote(note, true)} changeColor={color => { if (selected) book.update(selected.id, item => ({ ...item, color })) }}
          remove={() => {
            if (!selected) return
            setDeleted(selected)
            book.remove(selected.id)
            setTab('highlights')
          }}
          ask={question => {
            if (!selected) return
            if (!settings.key) setDialog({ note: selected, question })
            else void book.explain(selected, settings, question)
          }}
          stop={() => { if (selected) book.cancel(selected.id) }} configure={configure}
        />
      </>}
    </main>
    {deleted && <div className="toast" role="status">Highlight removed
      <button className="undo" onClick={() => {
        book.restore(deleted)
        showNote(deleted)
        setDeleted(null)
      }}>Undo</button></div>}
    {dialog && <SettingsDialog initial={settings} pending={!!dialog.note} close={() => setDialog(null)}
      save={config => {
        if (settings.key !== config.key || settings.provider !== config.provider) book.cancelAll()
        save(config)
        setDialog(null)
        if (config.key && dialog.note) void book.explain(dialog.note, config, dialog.question)
        else message(config.key ? 'AI settings saved for this tab.' : 'API key removed from this tab.')
      }}/>}
  </>
}

export function App() {
  const [paper, setPaper] = useState<Paper | null>(null)
  const [settings, setSettings] = useState(readPreferences)
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const opening = useRef<AbortController | null>(null)
  const message = useCallback((text: string) => setToast(text), [])
  const choose = () => input.current?.click()

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 5500)
    return () => clearTimeout(timer)
  }, [toast])

  const load = useCallback(async (file?: File) => {
    opening.current?.abort()
    const controller = new AbortController()
    opening.current = controller
    setLoading(true)
    setToast('')
    try {
      const next = await openPaper(file, controller.signal)
      if (!controller.signal.aborted) setPaper(next)
      else void next.task.destroy()
    } catch (error) {
      if (!controller.signal.aborted) setToast(error instanceof Error ? error.message : 'Could not open this PDF.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    return () => opening.current?.abort()
  }, [load])

  useEffect(() => {
    document.title = paper ? paper.name + ' · ResearchPal' : 'ResearchPal'
    return () => { void paper?.task.destroy().catch(() => {}) }
  }, [paper])

  return <div className="app" onDragOver={e => {
    if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) }
  }} onDragLeave={e => { if (!e.relatedTarget) setDragging(false) }}
    onDrop={e => {
      e.preventDefault()
      setDragging(false)
      const file = e.dataTransfer.files[0]
      if (file) void load(file)
    }}>
    <input ref={input} type="file" hidden accept=".pdf,application/pdf" aria-label="Choose PDF file"
      onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = '' }} />
    {paper && <Workspace key={paper.hash} paper={paper} settings={settings} setSettings={setSettings}
      message={message} choose={choose} sample={() => void load()}/>}
    {!paper && !loading && <div className="fallback"><img src="/mark.svg" alt="" width={48}/><h1>ResearchPal</h1>
      <button className="button primary" onClick={choose}><FolderOpen /> Open PDF</button></div>}
    {(loading || dragging) && <div className={'overlay' + (dragging ? ' drag' : '')} role="status">
      {dragging ? <><FolderOpen/>Drop your PDF here</> : <><LoaderCircle className="spin"/>Opening paper…</>}
    </div>}
    {toast && <div className="toast" role="status">{toast}<IconButton label="Dismiss" onClick={() => setToast('')}><X size={16}/></IconButton></div>}
  </div>
}
