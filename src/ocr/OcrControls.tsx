import { storagePlace } from '../shared/platform.ts'
import { useEffect, useRef, useState } from 'react'
import { Files, FileText, LoaderCircle, LockKeyhole, Scan, ScanText, X } from 'lucide-react'
import { IconButton } from '../components/Controls.tsx'
import type { Paper } from '../reader/pdf.ts'
import type { Ocr } from './useOcr.ts'
import { ReviewDialog } from './ReviewDialog.tsx'

interface Props { ocr: Ocr, page: number, paper: Paper }

function OcrDialog({ ocr, page, paper, review }: Props & { review: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const ready = ocr.pages.has(page)
  const [scope, setScope] = useState<'page' | 'area' | 'all'>('page')
  const alreadySaved = scope !== 'all' && ocr.saved.has(page)
  const [keep, setKeep] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState(false)
  const close = () => ocr.setOpen(false)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={dialog} className="settings-dialog ocr-dialog" aria-labelledby="ocr-title" onCancel={close}
    onClick={e => { if (e.target === dialog.current) close() }}>
    <form onSubmit={e => {
      e.preventDefault()
      if (confirm) void ocr.clear().catch(() => setError(true))
      else if (scope === 'area') ocr.pick(page, keep || alreadySaved)
      else void ocr.start(page, scope, keep || alreadySaved)
    }}>
      <div className="dialog-heading">
        <div className="dialog-icon"><ScanText size={20}/></div>
        <h2 id="ocr-title">{confirm ? 'Clear OCR for this paper?' : 'Recognize text'}</h2>
        {!confirm && <span className="pro-badge">Pro</span>}
        <IconButton label="Close OCR" onClick={close}><X/></IconButton>
      </div>
      {confirm ? <>
        <div className="dialog-fields">
          <p>Remove all recognized lines and corrections for this paper from {storagePlace}? Your original PDF, highlights, notes and explanations will stay.</p>
          {error && <p role="alert">Could not clear saved text. Please retry.</p>}
        </div>
        <footer>
          <button type="button" className="button secondary" onClick={() => setConfirm(false)}>Cancel</button>
          <button className="button secondary danger">Clear recognized text</button>
        </footer>
      </> : <>
        <div className="dialog-fields">
          <p><strong>OpenThai 2.2 OCR Text</strong> makes printed Thai and English selectable in scanned pages and images.</p>
          {ready && <div className="ocr-current">
            <span>Page {page} · {ocr.saved.has(page) ? 'Saved in ' + storagePlace : 'This session'}</span>
            <button type="button" className="text-button" onClick={review}>Review text</button>
          </div>}
          <fieldset>
            <legend>What to recognize</legend>
            <label>
              <input type="radio" name="scope" checked={scope === 'page'} onChange={() => setScope('page')}/>
              <FileText/><span><strong>This page · {page}</strong>Keep existing text and read text in pictures.</span>
            </label>
            <label>
              <input type="radio" name="scope" checked={scope === 'area'} onChange={() => setScope('area')}/>
              <Scan/><span><strong>Select an area</strong>Draw a box around a figure, table or passage.</span>
            </label>
            {paper.pdf.numPages > 1 && ocr.pages.size < paper.pdf.numPages && <label>
              <input type="radio" name="scope" checked={scope === 'all'} onChange={() => setScope('all')}/>
              <Files/><span><strong>All scanned pages</strong>Skip pages that already have selectable text.</span>
            </label>}
          </fieldset>
          {ocr.available && <label className="ocr-keep">
            <input type="checkbox" checked={keep || alreadySaved} disabled={alreadySaved} onChange={e => setKeep(e.target.checked)}/>
            Remember recognized text in {storagePlace}
          </label>}
          <div className="privacy"><LockKeyhole size={16}/><span>Runs in {storagePlace} without an API key. Your PDF and page images stay on this device.</span></div>
          <small>Check names and numbers against the scan. Handwriting and equations may be misread.</small>
        </div>
        <footer>
          {ocr.pages.size > 0 && <button type="button" className="text-button danger" onClick={() => setConfirm(true)}>Clear OCR</button>}
          <button type="button" className="button secondary" onClick={close}>Cancel</button>
          <button className="button primary">{scope === 'area' ? <><Scan/>Draw area</> : <><ScanText/>Start OCR</>}</button>
        </footer>
      </>}
    </form>
  </dialog>
}

export function OcrControls({ ocr, page, paper, scanned }: Props & { scanned: boolean }) {
  const [hidden, setHidden] = useState<number>()
  const [review, setReview] = useState(false)
  const { progress, notice, picking, changePage } = ocr
  useEffect(() => {
    changePage()
    setReview(false)
  }, [page, changePage])
  const lines = ocr.pages.get(page)
  const hint = (scanned || lines) && hidden !== page
  function openReview() {
    ocr.setOpen(false)
    setReview(true)
  }
  if (picking) return <div className="ocr-bar">
    <Scan size={18}/><span role="status">Drag around text on page {picking.page}. Release to recognize it.</span>
    <button className="text-button" onClick={ocr.cancelPick}>Cancel selection</button>
  </div>
  return <>
    {(progress || notice || hint) && <div className={'ocr-bar' + (!notice && !progress && !lines ? ' scan-warning' : '')}>
      {progress ? <LoaderCircle size={17} className="spin"/> : <ScanText size={18}/>}
      <span role="status">{progress
        ? 'Recognizing page ' + progress.page + (progress.all ? ' of ' + paper.pdf.numPages : '') + '…'
        : notice || (lines ? 'OCR text · Page ' + page : 'No selectable text on page ' + page + '.')}</span>
      {progress ? <button className="text-button" onClick={ocr.stop}>Stop OCR</button>
        : <>
          {lines && <button className="text-button" onClick={openReview}>Review text</button>}
          <button className="text-button" onClick={() => ocr.setOpen(true)}>{lines || notice ? 'OCR options' : 'Recognize text'}</button>
          <IconButton label="Dismiss OCR message" onClick={() => { setHidden(page); ocr.dismiss() }}><X/></IconButton>
        </>}
    </div>}
    {ocr.open && <OcrDialog ocr={ocr} page={page} paper={paper} review={openReview}/>}
    {review && lines && <ReviewDialog key={page} ocr={ocr} lines={lines} page={page} paper={paper} close={() => setReview(false)}/>}
  </>
}
