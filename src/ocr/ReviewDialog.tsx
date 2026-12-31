import { storagePlace } from '../shared/platform.ts'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, ScanText, X } from 'lucide-react'
import type { RenderTask } from 'pdfjs-dist'
import { IconButton } from '../components/Controls.tsx'
import type { Paper } from '../reader/pdf.ts'
import type { OcrLine } from './model.ts'
import type { Ocr } from './useOcr.ts'

interface ReviewProps {
  paper: Paper
  page: number
  lines: OcrLine[]
  ocr: Ocr
  close: () => void
}

// Render a small crop directly from the original page. A reader on a phone
// needs a legible source line even when the main reader is zoomed far out.
function Preview({ paper, page, line }: Pick<ReviewProps, 'paper' | 'page'> & { line: OcrLine }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let disposed = false
    let render: RenderTask | undefined
    setError(false)
    async function paint() {
      const source = await paper.pdf.getPage(page)
      if (disposed) return
      const view = source.getViewport({ scale: 1 })
      const scale = Math.min(1400 / (line.w * view.width), 106 / (line.h * view.height), 6000 / Math.max(view.width, view.height))
      const viewport = source.getViewport({ scale })
      const canvas = ref.current!
      canvas.width = Math.ceil(line.w * viewport.width) + 12
      canvas.height = Math.ceil(line.h * viewport.height) + 12
      const transform = [1, 0, 0, 1, 6 - line.x * viewport.width, 6 - line.y * viewport.height]
      render = source.render({ canvas, viewport, transform, background: 'white', annotationMode: 0 })
      await render.promise
    }
    void paint().catch(() => { if (!disposed) setError(true) })
    return () => { disposed = true; render?.cancel() }
  }, [paper, page, line])
  return <div className="ocr-preview">
    <canvas ref={ref} hidden={error} aria-label="Original printed line" />
    {error && <small>Could not load the preview. Check the original page.</small>}
  </div>
}

export function ReviewDialog({ paper, page, lines, ocr, close }: ReviewProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState(() => lines.map(line => line.text))
  const [keep, setKeep] = useState(ocr.saved.has(page))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    dialog.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  async function save() {
    const blank = draft.findIndex(text => !text.trim())
    if (blank >= 0) {
      setIndex(blank)
      setError('Enter text for each recognized line.')
      return
    }
    setBusy(true)
    try {
      await ocr.edit(page, lines.map((line, i) => ({ ...line, text: draft[i]!.trim() })), keep)
      close()
    } catch {
      setError('Could not update saved text. Check your browser storage and retry.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="settings-dialog ocr-review" aria-labelledby="ocr-review-title" onCancel={close}>
    <div className="dialog-heading">
      <div className="dialog-icon"><ScanText size={20}/></div>
      <h2 id="ocr-review-title">Review text · Page {page}</h2>
      <IconButton label="Close review" onClick={close}><X/></IconButton>
    </div>
    <div className="dialog-fields">
      <p>Compare each line with the scan. Corrections apply to future selections. Existing highlights stay unchanged.</p>
      <div className="ocr-lines" role="group" aria-label="Recognized lines">
        {lines.map((line, i) => <button key={i} aria-current={i === index} onClick={() => setIndex(i)}>
          <span>{i + 1}</span><strong>{draft[i] || 'Empty line'}</strong>
          {line.confidence < .9 && draft[i] === line.text && <small>Check</small>}
        </button>)}
      </div>
      <div className="ocr-current">
        <strong>Original line {index + 1} of {lines.length}</strong>
        <IconButton label="Previous OCR line" disabled={!index} onClick={() => setIndex(index - 1)}><ChevronUp/></IconButton>
        <IconButton label="Next OCR line" disabled={index === lines.length - 1} onClick={() => setIndex(index + 1)}><ChevronDown/></IconButton>
      </div>
      <Preview paper={paper} page={page} line={lines[index]!}/>
      <label className="field">Recognized line
        <textarea key={index} value={draft[index]} rows={2} maxLength={2000} spellCheck={false}
          onChange={e => { setError(''); setDraft(draft.with(index, e.target.value.replace(/\n/g, ' '))) }}/>
      </label>
      {ocr.available && <label className="ocr-keep">
        <input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)}/>
        Remember this page’s text in {storagePlace}
      </label>}
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
    <footer>
      <button className="button secondary" onClick={close}>Cancel</button>
      <button className="button primary" disabled={busy} onClick={() => void save()}>Save changes</button>
    </footer>
  </dialog>
}
