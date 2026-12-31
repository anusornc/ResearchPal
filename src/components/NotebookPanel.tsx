import { storagePlace } from '../shared/platform.ts'
import { useState } from 'react'
import {
  Bookmark, Check, ChevronDown, Download, FileDown, FileJson, Highlighter, LoaderCircle,
  Pencil, Search, Sparkles, Trash2, Upload, X,
} from 'lucide-react'
import { colors, orderNotes, type Bookmark as SavedPage, type Note } from '../reader/annotations.ts'
import { exportAnnotated, exportBackup, exportMarkdown } from '../reader/exports.ts'
import { findInNote, type Notebook } from '../reader/notebook.ts'
import type { Paper } from '../reader/pdf.ts'
import type { SaveStatus } from '../reader/useNotebook.ts'
import { IconButton } from './Controls.tsx'
import { usePopup } from './usePopup.ts'

export interface NotebookProps {
  paper: Paper
  data: Notebook
  status: SaveStatus
  choose: (note: Note) => void
  jump: (page: number) => void
  toggleBookmark: (page?: number) => void
  renameBookmark: (page: number, label: string) => void
  importBackup: () => void
  message: (text: string) => void
}

function ExportMenu({ paper, data, status, importBackup, message }: NotebookProps) {
  const { open, setOpen, menu } = usePopup()
  const [busy, setBusy] = useState(false)
  const noMarks = !data.notes.length && !data.bookmarks.length
  const empty = noMarks && !data.reading?.plans.length
  async function savePdf() {
    setOpen(false)
    setBusy(true)
    try {
      await exportAnnotated(paper, data)
    } catch {
      message('Unable to annotate this PDF. Export your notes as Markdown or download a backup.')
    } finally { setBusy(false) }
  }

  return <div className="export">
    <span className="save-status" role="status">
      {status === 'saved' ? <><Check/> Saved in {storagePlace}</> : status === 'saving' ? 'Saving…' : 'Changes not saved. Download a backup.'}
    </span>
    <div ref={menu} className="export-buttons">
      <button className="button secondary" title="Export notes and bookmarks as Markdown"
        disabled={empty} onClick={() => exportMarkdown(paper.name, data)}>
        <Download/>{data.notes.length ? 'Export highlights' : data.bookmarks.length ? 'Export bookmarks' : 'Export notes'}
      </button>
      <button className="button secondary" aria-label="More export options" aria-expanded={open} disabled={busy}
        title="PDF, backup and import" onClick={() => setOpen(!open)}>
        {busy ? <LoaderCircle className="spin"/> : <ChevronDown/>}
      </button>
      {open && <div className="popup export-options">
        <button onClick={() => void savePdf()} disabled={noMarks}><FileDown/>Annotated PDF</button>
        <button onClick={() => {
          setOpen(false)
          exportBackup({ hash: paper.hash, pages: paper.pdf.numPages, name: paper.name }, data)
        }} disabled={empty}><FileJson/>Download backup (.json)</button>
        <button onClick={() => { setOpen(false); importBackup() }}><Upload/>Import backup</button>
      </div>}
    </div>
  </div>
}

function BookmarkRow({ item, jump, toggleBookmark, renameBookmark }: NotebookProps & { item: SavedPage }) {
  const [draft, setDraft] = useState<string | null>(null)
  const { page, label } = item
  if (draft !== null) return <form className="bookmark-row" onSubmit={e => {
    e.preventDefault()
    renameBookmark(page, draft)
    setDraft(null)
  }}>
    <input autoFocus aria-label="Bookmark label" placeholder={'Name page ' + page} maxLength={160}
      value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setDraft(null) }}/>
    <IconButton type="submit" label="Save bookmark label"><Check/></IconButton>
    <IconButton label="Cancel editing" onClick={() => setDraft(null)}><X/></IconButton>
  </form>
  return <div className="bookmark-row">
    <button className="bookmark-link" onClick={() => jump(page)}>
      <Bookmark size={17} fill="currentColor"/>
      <span>{label || 'Page ' + page}{label && <small>Page {page}</small>}</span>
    </button>
    <IconButton label={'Edit bookmark on page ' + page} onClick={() => setDraft(label)}><Pencil/></IconButton>
    <IconButton label={'Delete bookmark on page ' + page} onClick={() => toggleBookmark(page)}><Trash2/></IconButton>
  </div>
}

export function NotebookPanel(props: NotebookProps & { view: 'highlights' | 'bookmarks' }) {
  const { data, view, choose, toggleBookmark } = props
  const [query, setQuery] = useState('')
  const marks = view === 'highlights'
  const results = marks ? orderNotes(data.notes.filter(note => findInNote(note, query))) : []
  const pages = [...data.bookmarks].sort((a, b) => a.page - b.page)

  return <>
    {marks && data.notes.length > 0 && <label className="search-box">
      <Search size={16}/><input type="search" autoComplete="off" aria-label="Search highlights and notes"
        placeholder="Search highlights and notes" value={query} onChange={e => setQuery(e.target.value)}/>
    </label>}
    {(marks ? data.notes.length > 0 : pages.length > 0) ? <div className="highlights-list">
      {marks ? results.length > 0 ? results.map(note =>
        <button key={note.id} onClick={() => choose(note)} className="highlight-item" data-color={note.color}>
          <div><span className="dot"/>Page {note.page}<span>{colors[note.color]}</span></div>
          <p>{note.text}</p>
          {note.memo?.trim() && <p className="memo-preview">{note.memo}</p>}
          {note.answer && <small><Sparkles size={13}/>{note.source === 'Example' ? 'Sample explanation' : 'Explanation saved'}</small>}
        </button>
      ) : <p className="no-results">No matching highlights or notes.</p>
      : pages.map(item => <BookmarkRow key={item.page} {...props} item={item}/>)}
    </div> : <div className="empty-panel">
      <div>{marks ? <Highlighter size={25}/> : <Bookmark size={25}/>}</div>
      <h2>{marks ? 'No highlights yet' : 'Save your place'}</h2>
      <p>{marks ? 'Drag across a line in the PDF to highlight it.' :
        'Use the bookmark icon in the toolbar or press B. Give a page a name here to find it later.'}</p>
      {!marks && <button className="button secondary" onClick={() => toggleBookmark()}><Bookmark/>Bookmark current page</button>}
    </div>}
    <ExportMenu {...props}/>
  </>
}
