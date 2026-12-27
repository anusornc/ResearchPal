import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronDown, Download, FileText, FolderOpen, Settings2 } from 'lucide-react'
import { download, type Paper } from '../reader/pdf.ts'

interface HeaderProps {
  paper: Paper
  connected: boolean
  choose: () => void
  sample: () => void
  configure: () => void
}

export function Header({ paper, connected, choose, sample, configure }: HeaderProps) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function click(e: Event) { if (!menu.current?.contains(e.target as Node)) setOpen(false) }
    function escape(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', click)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', click); document.removeEventListener('keydown', escape) }
  }, [open])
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
        {!paper.sample && <button onClick={() => { setOpen(false); sample() }}><BookOpen/>Open sample paper</button>}
      </div>}
    </div>
    <div className="header-actions">
      <button className={'button settings-trigger' + (connected ? ' connected' : '')} aria-label="AI settings" onClick={configure} title={connected ? 'API key set for this tab' : 'Add an API key'}>
        <Settings2/><span>AI settings</span>
      </button>
      <button className="button primary open-file" aria-label="Open PDF" onClick={choose}><FolderOpen/>Open PDF</button>
    </div>
  </header>
}
