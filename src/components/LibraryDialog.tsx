import { useEffect, useRef, useState } from 'react'
import {
  Bookmark, Check, Compass, Download, FileJson, FileText, FolderOpen, HardDrive, Highlighter,
  LibraryBig, LoaderCircle, Search, Trash2, X,
} from 'lucide-react'
import { library, type LibraryEntry } from '../reader/library.ts'
import { guideFor, screeningDecision } from '../reader/guides.ts'
import { findInPaper, type Notebook } from '../reader/notebook.ts'
import { exportBackup, exportMarkdown } from '../reader/exports.ts'
import { readPosition } from '../reader/storage.ts'
import type { Paper } from '../reader/pdf.ts'
import { IconButton } from './Controls.tsx'

interface LibraryProps {
  paper: Paper
  notebook: Notebook
  close: () => void
  choose: (hash?: string) => void
  resume: (file: File, hash: string) => void
  removed: (hash: string) => void
}

function PaperRow({ entry, current, open, remove, keep, busy }: {
  entry: LibraryEntry, current: boolean, open: () => void, remove: () => void, keep: () => void, busy: boolean
}) {
  const [confirm, setConfirm] = useState(false)
  const { hash, name, pages, notes, bookmarks, kept } = entry
  const { page } = readPosition(hash, pages)
  const plan = entry.reading?.plans.find(p => p.id === entry.reading?.active)
  const decision = screeningDecision(entry.reading)
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  return <article className="library-entry" aria-label={name}>
    <div className="entry-title">
      <div className="entry-icon"><FileText size={21}/></div>
      <div>
        <h3>{name}</h3>
        <span>{current ? 'Reading now' : date.format(entry.openedAt)}</span>
        {kept && <span className="copy-label"><Check size={12}/>PDF saved</span>}
        {decision && <span className="screening-label" data-decision={decision}>{decision}</span>}
      </div>
    </div>
    <div className="entry-stats">
      <span>Page {page} of {pages}</span>
      <span><Highlighter/>{notes.length} highlight{notes.length === 1 ? '' : 's'}</span>
      <span><Bookmark/>{bookmarks.length} bookmark{bookmarks.length === 1 ? '' : 's'}</span>
      {plan && <span><Compass/>{guideFor(plan.id).title} · {plan.finished ? 'Complete' : plan.line ?
        'Line ' + (plan.line.index + 1) : 'Step ' + (plan.step + 1)}</span>}
    </div>
    <div className="progress"><span style={{ width: 100 * page / pages + '%' }}/></div>
    {confirm ? <div className="confirm-remove">
      <p>Remove this paper, its saved copy, highlights, replies, bookmarks and reading guides from this browser? Your original PDF stays on disk.</p>
      <div>
        <button className="button secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        <button className="button danger" disabled={busy} onClick={remove}>Delete paper and notes</button>
      </div>
    </div> : <div className="entry-actions">
      {current || kept ? <button className="text-button" disabled={busy} onClick={keep}>
        <HardDrive size={15}/>{kept ? 'Remove PDF copy' : 'Keep PDF in this browser'}
      </button> : <span className="notes-only">Notes only</span>}
      <div className="entry-buttons">
        <IconButton label={'Export Markdown for ' + name} disabled={busy} onClick={() => exportMarkdown(name, entry)}><Download/></IconButton>
        <IconButton label={'Download backup for ' + name} disabled={busy} onClick={() => exportBackup(entry, entry)}><FileJson/></IconButton>
        <IconButton label={'Remove from library, ' + name} disabled={busy} onClick={() => setConfirm(true)}><Trash2/></IconButton>
        {!current && <button className="button secondary" disabled={busy} onClick={open}>{kept ? 'Resume' : 'Choose PDF'}</button>}
      </div>
    </div>}
  </article>
}

export function LibraryDialog({ paper, notebook, close, choose, resume, removed }: LibraryProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    void library.recent().then(setEntries).catch(() => setError('Browser storage is unavailable. Export your notes before closing.'))
    return () => el.close()
  }, [])

  async function perform(operation: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await operation()
    } catch {
      setError('Could not update the library. Check available browser storage and try again.')
    } finally { setBusy(false) }
  }

  async function open(entry: LibraryEntry) {
    const file = entry.kept && await library.file(entry.hash)
    close()
    if (file) resume(new File([file], entry.name, { type: 'application/pdf' }), entry.hash)
    else choose(entry.hash)
  }

  async function keep(entry: LibraryEntry) {
    if (!entry.kept && entry.hash !== paper.hash) return
    await library.keep(entry.hash, entry.kept ? null : paper.blob)
    setEntries(await library.recent())
  }

  async function remove(entry: LibraryEntry) {
    await library.remove(entry.hash)
    setEntries(items => items?.filter(e => e.hash !== entry.hash) ?? [])
    removed(entry.hash)
  }

  const results = entries?.map(entry => entry.hash === paper.hash ? { ...entry, ...notebook } : entry)
    .filter(entry => findInPaper(entry, query))

  return <dialog ref={dialog} className="settings-dialog library-dialog" aria-labelledby="library-title"
    onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <div className="library-body">
      <div className="dialog-heading">
        <div className="dialog-icon"><LibraryBig size={20}/></div>
        <h2 id="library-title">Library</h2>
        <IconButton label="Close library" onClick={close}><X/></IconButton>
      </div>
      <p className="library-intro">Notes and reading positions are saved in this browser. Keep a PDF copy here to reopen it without choosing the file again.</p>
      {!!entries?.length && <label className="search-box">
        <Search size={16}/><input type="search" autoComplete="off" aria-label="Search library" placeholder="Search papers, highlights, notes and bookmarks"
          value={query} onChange={e => setQuery(e.target.value)}/>
      </label>}
      {error && <p role="alert" className="field-error">{error}</p>}
      <div className="paper-list" aria-busy={busy || !entries}>
        {!entries && !error && <LoaderCircle className="spin" aria-label="Loading papers"/>}
        {results?.map(entry => <PaperRow key={entry.hash} entry={entry} current={entry.hash === paper.hash}
          busy={busy} open={() => void perform(() => open(entry))} remove={() => void perform(() => remove(entry))}
          keep={() => void perform(() => keep(entry))}/>)}
        {results?.length === 0 && (entries?.length ? <p className="no-results">No papers match your search.</p> :
          <div className="empty-panel"><div><FileText size={25}/></div>
            <h2>Your papers will appear here</h2><p>Open a PDF to start your library. The sample is kept separately.</p>
          </div>)}
      </div>
      <footer>
        <span>{entries && entries.length + (entries.length === 1 ? ' paper' : ' papers')}</span>
        <button className="button primary" disabled={busy} onClick={() => { close(); choose() }}><FolderOpen/>Open PDF</button>
      </footer>
    </div>
  </dialog>
}
