import { storagePlace } from '../shared/platform.ts'
import { useState } from 'react'
import { BookOpen, ChevronRight, FileText, FolderOpen, LibraryBig } from 'lucide-react'
import type { LibraryEntry } from '../reader/library.ts'
import { readPosition } from '../reader/storage.ts'
import { canLinkPdf, type Recovery } from '../reader/fileAccess.ts'
import { Brand } from './Header.tsx'
import { useLegal } from '../legal/LegalDialog.tsx'
import { LibraryDialog, type ChoosePaper } from './LibraryDialog.tsx'
import './resume.css'

interface Props {
  entry: LibraryEntry
  recovery?: Recovery
  update: (entry: LibraryEntry) => void
  error: string
  keep: boolean
  setKeep: (keep: boolean) => void
  choose: ChoosePaper
  sample: () => void
}

export function ResumePaper({ entry, recovery, update, error, keep, setKeep, choose, sample }: Props) {
  const [showLibrary, setShowLibrary] = useState(false)
  const showDocument = useLegal()
  const { name, hash, pages, notes, bookmarks } = entry
  const { page } = readPosition(hash, pages)
  const linkOnce = !entry.linked && !entry.kept && canLinkPdf()
  const canResume = entry.linked && recovery !== 'locate'
  function instructions() {
    if (recovery === 'permission') return `Select Resume and allow access to return to page ${page}. If offered, choose “Allow on every visit” to skip this step next time.`
    if (canResume) return `Your PDF is linked. Resume on page ${page}.`
    if (linkOnce) return `Choose or drop the original PDF once to link it. Your notes are saved and you’ll return to page ${page}.`
    return `Your place and notes are saved. Choose the original PDF or drop it here to return to page ${page}.`
  }
  return <>
    <header className="topbar">
      <Brand/>
      <div className="header-actions">
        <button className="button settings-trigger" aria-label="Library" title="Library" onClick={() => setShowLibrary(true)}>
          <LibraryBig/><span>Library</span>
        </button>
        <button className="button secondary open-file" aria-label="Open PDF" title="Open another PDF" onClick={() => choose()}>
          <FolderOpen/>Open another PDF
        </button>
      </div>
    </header>
    <main className="resume-screen">
      <section aria-labelledby="resume-title">
        <div className="resume-icon"><BookOpen size={26}/></div>
        <h1 id="resume-title">Continue reading</h1>
        <p>{instructions()}</p>
        <button type="button" className="resume-file" onClick={() => choose(entry)}
          aria-label={(canResume ? 'Resume linked PDF ' : 'Locate original for ') + name + ', page ' + page}>
          <FileText size={24}/>
          <span className="resume-name">
            <strong>{name}</strong>
            <span>Page {page} of {pages} · {notes.length} highlight{notes.length === 1 ? '' : 's'} · {bookmarks.length} bookmark{bookmarks.length === 1 ? '' : 's'}</span>
          </span>
          <ChevronRight size={17}/>
        </button>
        <label><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)}/>
          Keep PDF in {storagePlace} as a separate copy
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        {canResume ? <>
          <button className="button primary" onClick={() => choose(entry)}><BookOpen/>Resume</button>
          {recovery === 'permission' && <button className="text-button" onClick={() => choose(entry, 'locate')}>Choose PDF instead</button>}
        </> : <button className="button primary" onClick={() => choose(entry, 'locate')}><FolderOpen/>Choose PDF</button>}
        <button className="text-button" onClick={sample}>Open sample paper</button>
        <button className="text-button" onClick={() => showDocument('terms')}>Terms &amp; privacy</button>
      </section>
    </main>
    {showLibrary && <LibraryDialog close={() => setShowLibrary(false)} choose={choose}
      updated={items => {
        const latest = items.find(item => item.hash === hash)
        if (latest && latest.linked !== entry.linked) update(latest)
      }}
      removed={removed => { if (removed === hash) sample() }}/>}
  </>
}
