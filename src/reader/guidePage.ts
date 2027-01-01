import { normalizeRects, type Rect } from './annotations.ts'
import type { SkimHighlight } from './aiGuide.ts'

// Measure only rendered pages. Runs are local PDF.js text nodes. Their indices
// survive zooming and virtualization even though the elements are replaced.
export function skimRects(item: SkimHighlight, runs: HTMLElement[], page: DOMRect): Rect[] {
  const boxes: DOMRect[] = []
  for (const { first, last, start, end } of item.ranges) {
    let offset = 0
    const previous = boxes.length
    for (let i = first; i <= last && offset < end; i++) {
      const node = runs[i]?.firstChild
      if (!node?.textContent) continue
      let from = -1, to = 0
      for (let j = 0; j < node.textContent.length && offset < end; j++) {
        if (/[\s\u00ad]/.test(node.textContent[j]!)) continue
        if (offset++ < start) continue
        if (from < 0) from = j
        to = j + 1
      }
      if (from < 0) continue
      const range = document.createRange()
      range.setStart(node, from)
      range.setEnd(node, to)
      boxes.push(...range.getClientRects())
    }
    if (offset !== end || previous === boxes.length) return []
  }
  return normalizeRects(boxes, page)
}
