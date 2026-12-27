import { usePopup } from './usePopup.ts'
import { BookOpen, ChevronDown, Compass, Download, FileText, FolderOpen, LibraryBig, Settings2, Upload } from 'lucide-react'
import { download, type Paper } from '../reader/pdf.ts'

interface HeaderProps {
  paper: Paper
  connected: boolean
  showGuides: () => void
  showLibrary: () => void
  importBackup: () => void
  choose: () => void
  sample: () => void
  configure: () => void
}

export function Header({ paper, connected, choose, sample, configure, showLibrary, showGuides, importBackup }: HeaderProps) {
  const { open, setOpen, menu } = usePopup()
  return <header className="topbar">
    <div className="brand"><img src="/mark.svg" alt="" width={34} height={34}/><span>ResearchPal</span></div>
    <span className="divider"/>
    <div ref={menu} className="paper-title">
      <button onClick={() => setOpen(!open)} title={paper.name} aria-label={'Document menu, ' + paper.name} aria-expanded={open}>
        <FileText size={17}/><span>{paper.name}</span><ChevronDown size={15}/>
      </button>
      {open && <div className="popup paper-options">
        <button onClick={() => { setOpen(false); choose() }}><FolderOpen/>Open another PDF</button>
        <button onClick={() => { setOpen(false); download(paper.blob, paper.name) }}><Download/>Download original PDF</button>
        <button onClick={() => { setOpen(false); importBackup() }}><Upload/>Import backup</button>
        {!paper.sample && <button onClick={() => { setOpen(false); sample() }}><BookOpen/>Open sample paper</button>}
      </div>}
    </div>
    <div className="header-actions">
      <button className="button settings-trigger guide-trigger" aria-label="Reading guide" title="Reading guide" onClick={showGuides}>
        <Compass/><span>Reading guide</span>
      </button>
      <button className="button settings-trigger" aria-label="Library" title="Library" onClick={showLibrary}>
        <LibraryBig/><span>Library</span>
      </button>
      <button className={'button settings-trigger' + (connected ? ' connected' : '')} aria-label="AI settings" onClick={configure} title={connected ? 'API key set for this tab' : 'Add an API key'}>
        <Settings2/><span>AI settings</span>
      </button>
      <button className="button primary open-file" aria-label="Open PDF" onClick={choose}><FolderOpen/>Open PDF</button>
    </div>
  </header>
}
