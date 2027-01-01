import { storagePlace } from '../shared/platform.ts'
import { useEffect, useRef, useState } from 'react'
import {
  Bookmark, Check, ChevronRight, Compass, Download, FileJson, FileText, FolderOpen, HardDrive, Highlighter,
  LibraryBig, Link2, LoaderCircle, Search, Trash2, Unlink, X,
} from 'lucide-react'
import { library, type LibraryEntry } from '../reader/library.ts'
import { guideFor, screeningDecision } from '../reader/guides.ts'
import { findInPaper, type Notebook } from '../reader/notebook.ts'
import { exportBackup, exportMarkdown } from '../reader/exports.ts'
import { readPosition } from '../reader/storage.ts'
import { rememberTab } from '../reader/tabFile.ts'
import { canLinkPdf } from '../reader/fileAccess.ts'
import { notifyDesktop } from '../reader/desktop.ts'
import { documentHash } from '../reader/identifiers.ts'
import { clearMacSelection, forgetMacFile, hasMacFiles, rememberMacFile } from '../reader/macFiles.ts'
import { maxPdfSize, type Paper } from '../reader/pdf.ts'
import { IconButton } from './Controls.tsx'

export type ChoosePaper = (entry?: LibraryEntry, action?: 'resume' | 'locate') => void

interface LibraryProps {
  paper?: Paper
  notebook?: Notebook
  close: () => void
  choose: ChoosePaper
  removed: (hash: string) => void
  updated?: (entries: LibraryEntry[]) => void
}

function PaperRow({ entry, current, open, remove, keep, unlink, busy }: {
  entry: LibraryEntry, current: boolean, open: () => void, remove: () => void, keep: () => void,
  unlink: () => void, busy: boolean
}) {
  const [confirm, setConfirm] = useState(false)
  const { hash, name, pages, notes, bookmarks, kept, linked } = entry
  const { page } = readPosition(hash, pages)
  const plan = entry.reading?.plans.find(p => p.id === entry.reading?.active)
  const decision = screeningDecision(entry.reading)
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  const inSession = !kept && !linked && !!library.sessionFile(hash)
  const action = current ? 'Return to' : kept ? 'Open saved copy of' : linked ? 'Resume linked PDF'
    : inSession ? 'Resume PDF' : 'Locate original for'
  return <article className="library-entry" aria-label={name}>
    <button type="button" className="entry-open" disabled={busy || confirm} onClick={open}
      aria-label={action + ' ' + name + ', page ' + page}>
      <span className="entry-title">
        <span className="entry-icon"><FileText size={21}/></span>
        <span className="entry-name">
          <strong>{name}</strong>
          <span>{current ? 'Reading now' : date.format(entry.openedAt)}</span>
          {!current && !kept && !linked && (inSession
            ? <span className="copy-label">This session</span> : <span className="notes-only">Notes only</span>)}
          {linked && <span className="copy-label"><Link2 size={13}/>Linked PDF</span>}
          {kept && <span className="copy-label"><Check size={12}/>PDF saved</span>}
          {decision && <span className="screening-label" data-decision={decision}>{decision}</span>}
        </span>
        <ChevronRight className="entry-arrow" size={18}/>
      </span>
      <span className="entry-stats">
        <span>Page {page} of {pages}</span>
        <span><Highlighter/>{notes.length} highlight{notes.length === 1 ? '' : 's'}</span>
        <span><Bookmark/>{bookmarks.length} bookmark{bookmarks.length === 1 ? '' : 's'}</span>
        {plan && <span><Compass/>{guideFor(plan.id).title} · {plan.finished ? 'Complete' : plan.line ?
          'Line ' + (plan.line.index + 1) : 'Step ' + (plan.step + 1)}</span>}
      </span>
      <span className="progress"><span style={{ width: 100 * page / pages + '%' }}/></span>
    </button>
    {confirm ? <div className="confirm-remove">
      <p>Remove this paper, its file link, saved copy, OCR text, highlights, replies, bookmarks and reading guides from {storagePlace}? Your original PDF stays on disk.</p>
      <div>
        <button className="button secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        <button className="button danger" disabled={busy} onClick={remove}>Delete paper and notes</button>
      </div>
    </div> : <div className="entry-actions">
      {(current || kept) && <button className="text-button" disabled={busy} onClick={keep}
        title={kept ? 'Remove the browser copy and keep your notes' : 'Save a separate copy that works even if the original moves'}>
        <HardDrive size={15}/>{kept ? 'Remove PDF copy' : 'Keep PDF in ' + storagePlace}
      </button>}
      <div className="entry-buttons">
        {linked && <IconButton label={'Forget file link for ' + name} disabled={busy} onClick={unlink}><Unlink/></IconButton>}
        <IconButton label={'Export Markdown for ' + name} disabled={busy} onClick={() => exportMarkdown(name, entry)}><Download/></IconButton>
        <IconButton label={'Download backup for ' + name} disabled={busy} onClick={() => exportBackup(entry, entry)}><FileJson/></IconButton>
        <IconButton label={'Remove from library, ' + name} disabled={busy} onClick={() => setConfirm(true)}><Trash2/></IconButton>
        {!current && <button className="button secondary" disabled={busy} onClick={open}>{kept || linked || inSession ? 'Resume' : 'Choose PDF'}</button>}
      </div>
    </div>}
  </article>
}

export function LibraryDialog({ paper, notebook, close, choose, removed, updated }: LibraryProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const originals = useRef<HTMLInputElement>(null)
  const [linkStatus, setLinkStatus] = useState('')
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
    setLinkStatus('')
    setBusy(true)
    try {
      await operation()
    } catch {
      setError('Could not update the library. Check available browser storage and try again.')
    } finally { setBusy(false) }
  }

  function open(entry: LibraryEntry) {
    close()
    if (entry.hash !== paper?.hash) choose(entry)
  }

  async function refresh() {
    const items = await library.recent()
    setEntries(items)
    updated?.(items)
  }

  // Older Mac libraries may have a notebook but no file reference. Only link
  // explicitly chosen originals whose contents match an existing notebook.
  const missing = entries?.filter(entry => !entry.linked && !entry.kept) ?? []
  async function reconnect(files: File[]) {
    const wanted = new Set(missing.map(entry => entry.hash))
    let linked = 0
    try {
      for (const [index, file] of files.entries()) {
        if (!dialog.current?.open || !wanted.size) break
        setLinkStatus('Checking PDF ' + (index + 1) + ' of ' + files.length + '…')
        if (file.size > maxPdfSize) continue
        const hash = await file.arrayBuffer().then(documentHash).catch(() => undefined)
        if (!hash || !wanted.has(hash) || !dialog.current?.open) continue
        const link = await rememberMacFile(file.name, index)
        if (!link) continue
        try {
          await library.link(hash, link)
        } catch (error) {
          await forgetMacFile(link)
          throw error
        }
        wanted.delete(hash)
        linked++
      }
    } finally {
      await clearMacSelection()
      await refresh()
      const skipped = files.length - linked
      setLinkStatus('Linked ' + linked + (linked === 1 ? ' PDF' : ' PDFs') + (skipped ? ' · ' + skipped + ' skipped' : ''))
    }
  }

  async function unlink(entry: LibraryEntry) {
    await library.link(entry.hash, null)
    if (entry.hash === paper?.hash) rememberTab(entry.hash)
    await refresh()
  }

  async function keep(entry: LibraryEntry) {
    if (entry.kept) await library.keep(entry.hash, null)
    else if (paper?.hash === entry.hash) await library.keep(entry.hash, paper.blob)
    else return
    // Saving or discarding a copy also releases the temporary file for this tab.
    if (entry.hash === paper?.hash) rememberTab(entry.hash)
    await refresh()
  }

  async function remove(entry: LibraryEntry) {
    await library.remove(entry.hash)
    setEntries(items => items?.filter(e => e.hash !== entry.hash) ?? [])
    removed(entry.hash)
  }

  const results = entries?.map(entry => entry.hash === paper?.hash ? { ...entry, ...notebook } : entry)
    .filter(entry => findInPaper(entry, query))

  return <dialog ref={dialog} className="settings-dialog library-dialog" aria-labelledby="library-title"
    onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <div className="library-body">
      <div className="dialog-heading">
        <div className="dialog-icon"><LibraryBig size={20}/></div>
        <h2 id="library-title">Library</h2>
        <IconButton label="Close library" onClick={close}><X/></IconButton>
      </div>
      <div className="library-intro">
        <p>Select a paper to resume.{!!missing.length && (canLinkPdf()
          ? ' For “Notes only”, choose the original PDF once to link it for future visits.'
          : ' For “Notes only”, choose the original PDF from your device.')}</p>
        {hasMacFiles() && missing.length > 0 && <>
          <input hidden ref={originals} type="file" multiple accept=".pdf,application/pdf" onClick={() => notifyDesktop('pdf')}
            onChange={event => {
              const files = Array.from(event.target.files ?? [])
              event.target.value = ''
              if (files.length) void perform(() => reconnect(files))
            }}/>
          <button className="text-button link-originals" disabled={busy} onClick={() => originals.current?.click()}>
            <Link2 size={15}/>Link PDFs
          </button> Choose one or more originals to match by content.
        </>}
        {linkStatus && <p role="status">{linkStatus}</p>}
      </div>
      {!!entries?.length && <label className="search-box">
        <Search size={16}/><input type="search" autoComplete="off" aria-label="Search library" placeholder="Search papers, highlights, notes and bookmarks"
          value={query} onChange={e => setQuery(e.target.value)}/>
      </label>}
      {error && <p role="alert" className="field-error">{error}</p>}
      <div className="paper-list" aria-busy={busy || !entries}>
        {!entries && !error && <LoaderCircle className="spin" aria-label="Loading papers"/>}
        {results?.map(entry => <PaperRow key={entry.hash} entry={entry} current={entry.hash === paper?.hash}
          busy={busy} open={() => open(entry)} remove={() => void perform(() => remove(entry))}
          unlink={() => void perform(() => unlink(entry))}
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
