import { tablet } from '../shared/platform.ts'
import { usePopup } from './usePopup.ts'
import { BookOpen, ChevronDown, Compass, Download, FileText, FolderOpen, LibraryBig, LoaderCircle, ScanText, Settings2, ShieldCheck, Sparkles, Upload } from 'lucide-react'
import { useLegal } from '../legal/LegalDialog.tsx'
import { download, type Paper, type Sample } from '../reader/pdf.ts'

interface HeaderProps {
  paper: Paper
  connected: boolean
  showGuides: () => void
  showAiGuide: () => void
  aiGuideOpen: boolean
  explaining: boolean
  showOcr: () => void
  scanning: boolean
  showLibrary: () => void
  importBackup: () => void
  choose: () => void
  sample: (name: Sample) => void
  configure: () => void
}

export function Brand() {
  return <div className="brand"><img src="/mark.svg" alt="" width={34} height={34}/><span>ResearchPal</span></div>
}

export function Header({ paper, connected, choose, sample, configure, showLibrary, showGuides,
  showAiGuide, aiGuideOpen, explaining, showOcr, scanning, importBackup }: HeaderProps) {
  const { open, setOpen, menu } = usePopup()
  const showDocument = useLegal()
  return <header className="topbar">
    <Brand/>
    <span className="divider"/>
    <div ref={menu} className="paper-title">
      <button onClick={() => setOpen(!open)} title={paper.name} aria-label={'Document menu, ' + paper.name} aria-expanded={open}>
        <FileText size={17}/><span>{paper.name}</span><ChevronDown size={15}/>
      </button>
      {open && <div className="popup paper-options">
        <button onClick={() => { setOpen(false); choose() }}><FolderOpen/>Open another PDF</button>
        <button disabled={scanning} onClick={() => { setOpen(false); showOcr() }}><ScanText/>Recognize text (OCR)<span className="pro-badge">Pro</span></button>
        <button onClick={() => { setOpen(false); download(paper.blob, paper.name) }}><Download/>{tablet ? 'Share original PDF' : 'Download original PDF'}</button>
        <button onClick={() => { setOpen(false); importBackup() }}><Upload/>Import backup</button>
        {paper.sample !== 'paper' && <button onClick={() => { setOpen(false); sample('paper') }}><BookOpen/>Open sample paper</button>}
        {paper.sample !== 'scan' && <button onClick={() => { setOpen(false); sample('scan') }}><ScanText/>Open scanned sample</button>}
        <button onClick={() => { setOpen(false); showDocument('terms') }}><ShieldCheck/>Terms &amp; privacy</button>
      </div>}
    </div>
    <div className="header-actions">
      <button className="button settings-trigger guide-trigger" aria-label="AI Guide" title="AI Guide"
        aria-expanded={aiGuideOpen} onClick={showAiGuide}>
        {explaining ? <LoaderCircle className="spin"/> : <Sparkles/>}<span>AI Guide</span>
      </button>
      <button className="button settings-trigger" aria-label="Reading guide" title="Reading guide" onClick={showGuides}>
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
