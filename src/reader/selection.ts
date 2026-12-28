import { cleanText, normalizeRects, type Note, type Passage } from './annotations.ts'
import { maxPassage } from '../shared/contracts.ts'

export function selectedPassage(root: HTMLElement): Passage | string | null {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer)) return null
  const layer = range.startContainer.parentElement?.closest('.textLayer')
  if (!layer) return null
  if (!layer.contains(range.endContainer)) return 'Select a passage on one page at a time.'
  const page = layer.closest<HTMLElement>('[data-page]')!
  const text = cleanText(selection.toString())
  if (!text) return null
  if (text.length > maxPassage) return 'Select a shorter passage (up to ' + maxPassage + ' characters).'
  // Browser ranges include duplicate boxes for fully selected parent spans.
  // Measure leaf text nodes so each glyph is painted once, even for wrapped lines.
  const boxes: DOMRect[] = []
  let ocr = false
  for (const span of layer.querySelectorAll('span:not(.markedContent)')) {
    const node = span.firstChild
    if (!node || node.nodeType !== Node.TEXT_NODE || !range.intersectsNode(node)) continue
    const part = document.createRange()
    part.selectNodeContents(node)
    if (node === range.startContainer) part.setStart(node, range.startOffset)
    if (node === range.endContainer) part.setEnd(node, range.endOffset)
    if (!part.collapsed) {
      boxes.push(...part.getClientRects())
      if (span.hasAttribute('data-ocr')) ocr = true
    }
  }
  const rects = normalizeRects(boxes, page.getBoundingClientRect())
  return rects.length ? { page: Number(page.dataset.page), text, rects, ...(ocr && { ocr }) } : null
}

export function noteAt(page: HTMLElement, notes: Note[], x: number, y: number) {
  const box = page.getBoundingClientRect()
  const px = (x - box.left) / box.width, py = (y - box.top) / box.height
  return notes.findLast(note => note.page === Number(page.dataset.page) &&
    note.rects.some(r => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h))
}
