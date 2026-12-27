import { useEffect, useRef, useState } from 'react'
import type { RenderTask } from 'pdfjs-dist'
import type { Paper } from './pdf.ts'
import { IconButton } from '../components/Controls.tsx'
import { Bookmark, X } from 'lucide-react'

function Thumbnail({ paper, page, active, bookmarked, jump }: { paper: Paper, page: number, active: boolean, bookmarked: boolean, jump: () => void }) {
  const box = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const obs = new IntersectionObserver(entries => setNear(!!entries[0]?.isIntersecting), { rootMargin: '200px' })
    obs.observe(box.current!)
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    if (active) box.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  useEffect(() => {
    if (!near) return
    let canceled = false
    let render: RenderTask | undefined
    void paper.pdf.getPage(page).then(pdfPage => {
      if (canceled) return
      const el = canvas.current!
      const viewport = pdfPage.getViewport({ scale: 224 / pdfPage.getViewport({ scale: 1 }).width })
      el.width = viewport.width
      el.height = viewport.height
      render = pdfPage.render({ canvas: el, viewport })
      return render.promise
    }).catch(() => { /* Navigation works even for pages without a preview. */ })
    return () => { canceled = true; render?.cancel() }
  }, [near, page, paper])
  return <button ref={box} onClick={jump} className="thumbnail" aria-current={active ? 'page' : undefined} aria-label={'Go to page ' + page}>
    <canvas aria-hidden ref={canvas} style={{ aspectRatio: paper.size.width / paper.size.height }} />{page}
    {bookmarked && <Bookmark className="thumb-bookmark" size={17} fill="currentColor" aria-label="Bookmarked"/>}
  </button>
}

export function Thumbnails({ paper, current, bookmarks, jump, close }: { paper: Paper, current: number, bookmarks: Set<number>, jump: (n: number) => void, close: () => void }) {
  return <nav className="thumbnails" aria-label="Page thumbnails">
    <div className="thumb-title">Pages <IconButton label="Close pages" onClick={close}><X size={16}/></IconButton></div>
    <div className="thumb-list">{Array.from({length: paper.pdf.numPages}, (_, i) =>
      <Thumbnail key={i} page={i+1} active={i+1 === current} bookmarked={bookmarks.has(i+1)} paper={paper} jump={() => jump(i+1)}/>
    )}</div>
  </nav>
}
