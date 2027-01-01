import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { FolderOpen, LoaderCircle, X } from 'lucide-react'
import { Assistant, type AssistantTab } from './components/Assistant.tsx'
import { Header } from './components/Header.tsx'
import { ResumePaper } from './components/ResumePaper.tsx'
import { GuideDialog } from './components/GuideDialog.tsx'
import { useSectionIndex } from './components/GuidePanel.tsx'
import { LibraryDialog, type ChoosePaper } from './components/LibraryDialog.tsx'
import { SettingsDialog } from './components/SettingsDialog.tsx'
import { IconButton } from './components/Controls.tsx'
import { Reader, type ReaderHandle } from './reader/Reader.tsx'
import { useOcr } from './ocr/useOcr.ts'
import { openWorkspace, type DocumentState, type OpenOptions } from './reader/openWorkspace.ts'
import { droppedPdf, pickPdf, type Recovery, type SelectedPdf } from './reader/fileAccess.ts'
import { desktopCommands, notifyDesktop } from './reader/desktop.ts'
import { useSkimming } from './reader/useSkimming.ts'
import { useNotebook } from './reader/useNotebook.ts'
import { chooseGuide, updateGuide, type GuideId, type Progress } from './reader/guides.ts'
import { readPreferences, savePreferences } from './reader/storage.ts'
import { library, type LibraryEntry } from './reader/library.ts'
import type { Sample } from './reader/pdf.ts'
import type { Note } from './reader/annotations.ts'
import type { Settings } from './shared/contracts.ts'

const AiGuideDialog = lazy(async () => ({ default: (await import('./components/AiGuide.tsx')).AiGuideDialog }))
const SkimPanel = lazy(async () => ({ default: (await import('./components/AiGuide.tsx')).SkimPanel }))

interface WorkspaceProps extends DocumentState {
  choose: ChoosePaper
  removed: (hash: string) => void
  sample: (name: Sample) => void
  message: (text: string) => void
  settings: Settings
  setSettings: (s: Settings) => void
}

function Workspace({ paper, entry, available, savedOcr, choose, removed, sample, message, settings, setSettings }: WorkspaceProps) {
  const book = useNotebook(entry, available, message)
  const ocr = useOcr(paper, savedOcr, available)
  const reader = useRef<ReaderHandle>(null)
  const [showLibrary, setShowLibrary] = useState(false)
  const [showGuides, setShowGuides] = useState(false)
  const skim = useSkimming(settings, item => reader.current?.jump(item.page, item.fraction), ocr.pages)
  const [skimming, setSkimming] = useState(false)
  const [reviewPage, setReviewPage] = useState<number>()
  const [incoming, setIncoming] = useState<string | null>(null)
  const [panel, setPanel] = useState(() => !matchMedia('(max-width: 860px)').matches)
  const [tab, setTab] = useState<AssistantTab>(entry.reading?.active ? 'guide' : 'explain')
  const plan = book.reading?.plans.find(p => p.id === book.reading?.active)
  const index = useSectionIndex(paper, !!plan && plan.id !== 'lines' && !plan.finished && !ocr.progress, ocr.pages)
  const [focus, setFocus] = useState(false)
  const [dialog, setDialog] = useState<{ note?: Note, question?: string, forGuide?: boolean } | null>(null)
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

  useEffect(() => {
    const remove = desktopCommands({
      library: () => setShowLibrary(true),
      settings: () => setDialog({}),
      find: () => reader.current?.find(),
    })
    notifyDesktop('paper')
    return () => {
      remove()
      notifyDesktop('empty')
    }
  }, [])

  function leaveSkimming() {
    if (skim.run?.status === 'running') skim.stop()
    setSkimming(false)
  }

  function showNote(note: Note, jump = false) {
    leaveSkimming()
    book.setActive(note.id)
    setTab('explain')
    setPanel(true)
    if (jump) reader.current?.jump(note.page, note.rects[0]?.y)
    if (focus) setFocus(false)
  }

  function configure() {
    setDialog({})
  }
  function selectGuide(id: GuideId | null) {
    leaveSkimming()
    const page = reader.current?.currentPage ?? 1
    if (id || book.reading) book.setReading(prev => chooseGuide(prev, id, page))
    setShowGuides(false)
    if (id) {
      setTab('guide')
      setPanel(id !== 'lines' || !matchMedia('(max-width: 860px)').matches)
    } else {
      if (tab === 'guide') setTab('explain')
      if (matchMedia('(max-width: 860px)').matches) setPanel(false)
    }
  }
  function changeGuide(patch: Partial<Omit<Progress, 'id'>>) {
    book.setReading(prev => prev && updateGuide(prev, patch))
  }
  function jump(page: number, fraction?: number) {
    reader.current?.jump(page, fraction)
    if (matchMedia('(max-width: 860px)').matches) setPanel(false)
  }
  function importBackup() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return
      if (file.size > 50 * 1024 * 1024) { message('Choose a backup smaller than 50 MB.'); return }
      void file.text().then(setIncoming).catch(() => message('Could not read this backup.'))
    }
    notifyDesktop('json')
    input.click()
  }
  useEffect(() => {
    if (incoming === null) return
    const merged = book.importBackup(incoming)
    setIncoming(null)
    if (merged) {
      if (merged.position) reader.current?.restore(merged.position)
      setTab(merged.reading?.active ? 'guide' : merged.active ? 'explain' : merged.notes.length ? 'highlights' : 'bookmarks')
      setPanel(true)
    }
  }, [incoming])
  function save(config: Settings) {
    setSettings(config)
    if (!savePreferences(config)) message('Preferences could not be saved in this browser.')
  }
  const selected = book.selected
  const showingSkim = skimming && !!skim.run && !!settings.key
  const aiGuideOpen = !!dialog?.forGuide || !!reviewPage || (showingSkim && panel)
  function review() {
    if (!settings.key) setDialog({ forGuide: true })
    else setReviewPage(reader.current?.currentPage ?? 1)
  }
  function showAiGuide() {
    if (!settings.key || !skim.run) return review()
    setSkimming(true)
    setPanel(true)
  }

  return <>
    {!focus && <Header paper={paper} choose={() => choose()} sample={sample} configure={configure} connected={!!settings.key}
      aiGuideOpen={aiGuideOpen} explaining={skim.run?.status === 'running'} showAiGuide={showAiGuide}
      showOcr={() => ocr.setOpen(true)} scanning={!!ocr.progress || !!ocr.picking}
      importBackup={importBackup} showGuides={() => setShowGuides(true)}
      showLibrary={() => { reader.current?.flush(); setShowLibrary(true) }}/>}
    {book.status === 'failed' && <div className="notice storage-error" role="alert">
      Changes aren’t being saved. Export your notes before closing this paper.
    </div>}
    <main className="workspace">
      <Reader ref={reader} paper={paper} ocr={ocr} notes={book.notes} active={selected?.id} panelOpen={panel && !focus}
        skim={showingSkim ? {
          items: skim.items, current: skim.current, opacity: skim.opacity, visible: skim.visible, step: skim.step,
          choose: item => { skim.choose(item, false); setPanel(true); setFocus(false) },
        } : undefined}
        guide={showingSkim ? undefined : plan} showGuide={() => { setTab('guide'); setPanel(true) }}
        moveLine={line => changeGuide({ line })} pauseGuide={() => selectGuide(null)}
        bookmarks={book.bookmarks} toggleBookmark={book.toggleBookmark}
        showPanel={() => setPanel(true)} focus={focus} toggleFocus={() => setFocus(!focus)}
        onSelect={(selection, color) => {
          leaveSkimming()
          book.highlight(selection, color, settings)
          setTab('explain')
          setPanel(true)
          if (focus) message('Highlight added. Exit focus mode to view it.')
        }}
        onOpen={showNote} onMessage={message}
      />
      {panel && !focus && <>
        <button className="panel-scrim" aria-label="Return to PDF" onClick={() => setPanel(false)}/>
        {showingSkim ? <Suspense fallback={null}><SkimPanel guide={skim} configure={configure} review={review}
          close={leaveSkimming}
          view={() => { if (skim.current) jump(skim.current.page, skim.current.fraction) }}
          save={async item => {
            const note = await reader.current?.skimNote(item)
            if (note) book.saveSkim(note)
          }}
          listen={async item => {
            const note = await reader.current?.skimNote(item)
            if (note) reader.current?.listenToAnswer(note)
            if (matchMedia('(max-width: 860px)').matches) setPanel(false)
          }}/></Suspense> : <Assistant note={selected} data={book.data} paper={paper} tab={tab} setTab={setTab} settings={settings}
          listenToAnswer={() => {
            reader.current?.listenToAnswer()
            if (matchMedia('(max-width: 860px)').matches) setPanel(false)
          }}
          showGuides={() => setShowGuides(true)} guide={plan && {
            plan, index, jump, change: changeGuide, pause: () => selectGuide(null),
            search: () => {
              reader.current?.find()
              if (matchMedia('(max-width: 860px)').matches) setPanel(false)
            },
          }}
          status={book.status} importBackup={importBackup} renameBookmark={book.renameBookmark}
          editMemo={memo => { if (selected) book.update(selected.id, item => ({ ...item, memo })) }}
          toggleBookmark={page => book.toggleBookmark(page ?? reader.current?.currentPage ?? 1)}
          jump={jump}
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
        />}
      </>}
    </main>
    {reviewPage && settings.key && <Suspense fallback={null}><AiGuideDialog current={reviewPage} paper={paper} ocr={ocr.pages} settings={settings}
      close={() => setReviewPage(undefined)}
      recognize={page => {
        setReviewPage(undefined)
        jump(page)
        ocr.setOpen(true)
      }}
      start={plan => {
        setReviewPage(undefined)
        setSkimming(true)
        setPanel(true)
        skim.start(plan)
      }}/></Suspense>}
    {showGuides && <GuideDialog reading={book.reading} choose={selectGuide} close={() => setShowGuides(false)}/>}
    {showLibrary && <LibraryDialog paper={paper} notebook={book.data} close={() => setShowLibrary(false)}
      choose={choose} removed={removed}/>}
    {deleted && <div className="toast" role="status">Highlight removed
      <button className="undo" onClick={() => {
        book.restore(deleted)
        showNote(deleted)
        setDeleted(null)
      }}>Undo</button></div>}
    {dialog && <SettingsDialog initial={settings} forGuide={dialog.forGuide} pending={!!dialog.note} close={() => setDialog(null)}
      save={config => {
        if (settings.key !== config.key || settings.provider !== config.provider) book.cancelAll()
        save(config)
        setDialog(null)
        if (config.key && dialog.forGuide) setReviewPage(reader.current?.currentPage ?? 1)
        else if (config.key && dialog.note) void book.explain(dialog.note, config, dialog.question)
        else message(config.key ? 'AI settings saved for this tab.' : 'API key removed from this tab.')
      }}/>}
  </>
}

export function App() {
  const [current, setCurrent] = useState<DocumentState | null>(null)
  const [previous, setPrevious] = useState<LibraryEntry | null>(null)
  const [keep, setKeep] = useState(false)
  const [recovery, setRecovery] = useState<Recovery>()
  const paper = current?.paper
  const [settings, setSettings] = useState(readPreferences)
  const [loading, setLoading] = useState(true)
  const [blocked, setBlocked] = useState(false)
  const [toast, setToast] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const opening = useRef<AbortController | null>(null)
  const message = useCallback((text: string) => setToast(text), [])
  const expected = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!toast || previous) return
    const timer = setTimeout(() => setToast(''), 5500)
    return () => clearTimeout(timer)
  }, [toast, previous])

  const load = useCallback(async (options: OpenOptions = {}) => {
    opening.current?.abort()
    const controller = new AbortController()
    opening.current = controller
    setLoading(true)
    setToast('')
    try {
      const next = await openWorkspace(options, controller.signal)
      if (!controller.signal.aborted) {
        setRecovery(next.recovery)
        setToast(next.warning)
        // Keep the open paper visible until its replacement has been verified.
        if (options.resume && next.recovery) return next.recovery
        const url = new URL(location.href)
        if (url.searchParams.get('sample') === 'scan' && next.document?.paper.sample !== 'scan') {
          url.searchParams.delete('sample')
          history.replaceState(history.state, '', url)
        }
        setCurrent(next.document)
        setPrevious(next.previous)
        setKeep(false)
      } else void next.document?.paper.task.destroy()
    } catch (error) {
      if (!controller.signal.aborted) setToast(error instanceof Error ? error.message : 'Could not open this PDF.')
    } finally {
      if (!controller.signal.aborted) { setLoading(false); setBlocked(false) }
    }
  }, [])

  useEffect(() => {
    const sample = new URLSearchParams(location.search).get('sample') === 'scan' ? 'scan' : undefined
    const waitForUpgrade = () => setBlocked(true)
    library.addEventListener('blocked', waitForUpgrade)
    void load({ startup: true, sample })
    // AppKit supplies the selected URL directly to WebKit's file picker.
    // Register only after first-use consent, including for Finder launches.
    const openPdf = () => {
      expected.current = undefined
      input.current?.click()
    }
    const remove = desktopCommands({ open: openPdf })
    notifyDesktop('ready')
    return () => {
      remove()
      library.removeEventListener('blocked', waitForUpgrade)
      opening.current?.abort()
    }
  }, [load])

  useEffect(() => {
    document.title = paper ? paper.name + ' · ResearchPal' : 'ResearchPal'
    return () => { void paper?.task.destroy().catch(() => {}) }
  }, [paper])

  function openFile(selection: SelectedPdf, hash?: string) {
    void load({ ...selection, expected: hash, keep: !!previous && hash === previous.hash && keep })
  }

  async function choose(entry?: LibraryEntry, action: 'resume' | 'locate' = 'resume') {
    // A cancelled picker or an incorrect revision must keep the selected paper
    // as the target for retry, without carrying over another paper's consent.
    if (previous && entry) {
      if (entry.hash !== previous.hash) {
        setKeep(false)
        setRecovery(undefined)
      }
      setPrevious(entry)
    }
    setToast('')
    if (action === 'resume' && entry && (entry.kept || entry.linked || library.sessionFile(entry.hash))) {
      const recovery = await load({ resume: entry.hash, keep: previous?.hash === entry.hash && keep && !entry.kept })
      if (recovery !== 'locate') return
    }
    try {
      const selection = await pickPdf(() => {
        expected.current = entry?.hash
        input.current?.click()
      })
      if (selection) openFile(selection, entry?.hash)
    } catch {
      setToast('The file could not be read. Choose the PDF again or drop it here.')
    }
  }

  return <div className="app" onDragOver={e => {
    if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) }
  }} onDragLeave={e => { if (!e.relatedTarget) setDragging(false) }}
    onDrop={e => {
      e.preventDefault()
      setDragging(false)
      void droppedPdf(e.dataTransfer).then(selection => {
        if (selection) openFile(selection, previous?.hash)
      })
    }}>
    <input ref={input} type="file" hidden onClick={() => notifyDesktop('pdf')} accept=".pdf,application/pdf" aria-label="Choose PDF file"
      onChange={e => {
        const file = e.target.files?.[0]
        if (file) openFile({ file }, expected.current)
        expected.current = undefined
        e.target.value = ''
      }} />
    {current && <Workspace key={current.paper.hash + current.entry.openedAt} {...current} settings={settings} setSettings={setSettings}
      message={message} choose={choose} sample={sample => void load({ sample })}
      removed={hash => {
        if (current.paper.hash === hash) {
          setCurrent(null)
          void load()
        }
      }}/>}
    {previous && <ResumePaper entry={previous} recovery={recovery} error={toast} keep={keep} setKeep={setKeep}
      update={entry => { setPrevious(entry); setRecovery(undefined); setToast('') }}
      choose={choose} sample={() => void load({ sample: 'paper' })}/>}
    {!paper && !previous && !loading && <div className="fallback"><img src="/mark.svg" alt="" width={48}/><h1>ResearchPal</h1>
      <button className="button primary" onClick={() => choose()}><FolderOpen /> Open PDF</button></div>}
    {(loading || dragging) && <div className={'overlay' + (dragging ? ' drag' : '')} role="status">
      {dragging ? <><FolderOpen/>Drop your PDF here</> : <><LoaderCircle className="spin"/>{blocked ? 'Close older ResearchPal tabs to finish updating your library.' : 'Opening paper…'}</>}
    </div>}
    {toast && !previous && <div className="toast" role="status">{toast}<IconButton label="Dismiss" onClick={() => setToast('')}><X size={16}/></IconButton></div>}
  </div>
}
