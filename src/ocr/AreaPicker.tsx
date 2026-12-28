import { useRef, useState, type PointerEvent } from 'react'
import type { Rect } from '../reader/annotations.ts'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
function point(event: PointerEvent<HTMLDivElement>) {
  const bounds = event.currentTarget.getBoundingClientRect()
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width),
    y: clamp((event.clientY - bounds.top) / bounds.height),
  }
}

export function AreaPicker({ pick }: { pick: (region: Rect) => void }) {
  const origin = useRef<{ x: number, y: number } | null>(null)
  const [region, setRegion] = useState<Rect>()
  const [small, setSmall] = useState(false)
  function update(event: PointerEvent<HTMLDivElement>) {
    if (!origin.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const end = point(event)
    const start = origin.current
    const rect = {
      x: Math.min(end.x, start.x), y: Math.min(end.y, start.y),
      w: Math.abs(end.x - start.x), h: Math.abs(end.y - start.y),
    }
    setRegion(rect)
    return rect
  }
  function reset() {
    origin.current = null
    setRegion(undefined)
  }
  return <div className="ocr-picker" onClick={e => e.stopPropagation()}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      setSmall(false)
      origin.current = point(e)
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={update} onPointerCancel={reset} onLostPointerCapture={reset}
    onPointerUp={e => {
      const rect = update(e)
      if (!rect) return
      reset()
      if (rect.w * e.currentTarget.clientWidth < 10 || rect.h * e.currentTarget.clientHeight < 5) setSmall(true)
      else pick(rect)
    }}>
    {region && <div style={{
      left: region.x * 100 + '%', top: region.y * 100 + '%', width: region.w * 100 + '%', height: region.h * 100 + '%',
    }}/>}
    {small && <span role="status">Drag a larger box around the text.</span>}
  </div>
}
