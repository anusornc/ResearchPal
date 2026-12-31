import { useLayoutEffect, useRef, type RefObject } from 'react'

function pair(touches: TouchList) {
  const a = touches[0]!, b = touches[1]!
  return {
    x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
    distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
  }
}

// Preview the gesture as a transform. Repaint PDF.js only once on release,
// keeping the point between the fingers at the same place on the page.
export function usePinch(area: RefObject<HTMLDivElement | null>, scale: number, zoom: (scale: number) => void, disabled: boolean) {
  const restore = useRef<(() => void) | undefined>(undefined)
  useLayoutEffect(() => {
    restore.current?.()
    restore.current = undefined
    if (disabled) return
    const root = area.current!
    let gesture: { first: ReturnType<typeof pair>, page: HTMLElement, x: number, y: number } | undefined
    let factor = 1, dx = 0, dy = 0
    const sheets = root.querySelector<HTMLElement>('.sheets')!
    function start(e: TouchEvent) {
      if (e.touches.length !== 2 || gesture) return
      const first = pair(e.touches)
      const page = document.elementFromPoint(first.x, first.y)?.closest<HTMLElement>('.sheet')
      if (!page || !root.contains(page)) return
      e.preventDefault()
      window.getSelection()?.removeAllRanges()
      const rect = page.getBoundingClientRect()
      gesture = { first, page, x: (first.x - rect.left) / rect.width, y: (first.y - rect.top) / rect.height }
      const box = sheets.getBoundingClientRect()
      sheets.style.transformOrigin = (first.x - box.left) + 'px ' + (first.y - box.top) + 'px'
    }
    function move(e: TouchEvent) {
      if (!gesture || e.touches.length !== 2) return
      e.preventDefault()
      const point = pair(e.touches)
      factor = Math.max(.25, Math.min(4, scale * point.distance / gesture.first.distance)) / scale
      dx = point.x - gesture.first.x
      dy = point.y - gesture.first.y
      sheets.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + factor + ')'
    }
    function cancel() {
      gesture = undefined
      factor = 1
      dx = dy = 0
      sheets.style.transform = sheets.style.transformOrigin = ''
    }
    function finish(e: TouchEvent) {
      if (!gesture || e.touches.length >= 2) return
      const { first, page, x, y } = gesture
      const left = first.x + dx, top = first.y + dy
      const next = Math.round(scale * factor * 100) / 100
      cancel()
      const align = () => {
        const rect = page.getBoundingClientRect()
        root.scrollBy(rect.left + x * rect.width - left, rect.top + y * rect.height - top)
      }
      if (Math.abs(next - scale) < .01) align()
      else { restore.current = align; zoom(next) }
    }
    root.addEventListener('touchstart', start, { passive: false })
    root.addEventListener('touchmove', move, { passive: false })
    root.addEventListener('touchend', finish)
    root.addEventListener('touchcancel', cancel)
    return () => {
      cancel()
      root.removeEventListener('touchstart', start)
      root.removeEventListener('touchmove', move)
      root.removeEventListener('touchend', finish)
      root.removeEventListener('touchcancel', cancel)
    }
  }, [area, scale, zoom, disabled])
}

function point(x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y)
  if (position) return { node: position.offsetNode, offset: position.offset }
  const range = document.caretRangeFromPoint?.(x, y)
  if (range) return { node: range.startContainer, offset: range.startOffset }
}

// In a margin WebKit and Chromium can return the text layer itself, with
// the caret after the entire page. Only accept carets in a nearby text run.
function caret(layer: Element, x: number, y: number) {
  const hit = point(x, y)
  if (hit?.node.nodeType === Node.TEXT_NODE && layer.contains(hit.node)) {
    const rect = hit.node.parentElement!.getBoundingClientRect()
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return hit
  }
  // A pen can land just outside the first or last letter.
  const candidates = [x + 6, x - 6]
  for (const nearby of candidates) {
    const span = document.elementFromPoint(nearby, y)?.closest('[data-run]')
    const node = span?.firstChild
    if (!span || !node || node.nodeType !== Node.TEXT_NODE || !layer.contains(span)) continue
    const rect = span.getBoundingClientRect()
    const edge = point(Math.max(rect.left + .5, Math.min(x, rect.right - .5)), y)
    if (edge?.node === node) return edge
  }
}

// Use the browser's real selection so a pen stroke follows the same text,
// OCR, geometry and consent rules as mouse highlighting.
export function penSelection(root: HTMLElement) {
  let active: { id: number, layer: Element, start: NonNullable<ReturnType<typeof caret>> } | undefined
  function down(event: PointerEvent) {
    if (event.pointerType !== 'pen' || event.button !== 0) return
    const layer = (event.target as Element).closest('.textLayer')
    if (!layer) return
    event.preventDefault()
    const start = caret(layer, event.clientX, event.clientY)
    if (!start) return
    root.setPointerCapture(event.pointerId)
    window.getSelection()?.removeAllRanges()
    active = { id: event.pointerId, layer, start }
  }
  function move(event: PointerEvent) {
    if (!active || event.pointerId !== active.id) return
    const end = caret(active.layer, event.clientX, event.clientY)
    if (!end) return
    window.getSelection()?.setBaseAndExtent(active.start.node, active.start.offset, end.node, end.offset)
  }
  function cancel(event: PointerEvent) {
    if (event.pointerId !== active?.id) return
    active = undefined
    if (event.type === 'pointercancel') window.getSelection()?.removeAllRanges()
  }
  function suppress(event: TouchEvent) {
    if (active && event.cancelable) event.preventDefault()
  }
  root.addEventListener('pointerdown', down)
  root.addEventListener('pointermove', move)
  root.addEventListener('pointerup', cancel)
  root.addEventListener('pointercancel', cancel)
  root.addEventListener('touchstart', suppress, { passive: false })
  root.addEventListener('touchmove', suppress, { passive: false })
  return {
    drawing: () => !!active,
    remove() {
      root.removeEventListener('pointerdown', down)
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerup', cancel)
      root.removeEventListener('pointercancel', cancel)
      root.removeEventListener('touchstart', suppress)
      root.removeEventListener('touchmove', suppress)
    },
  }
}
