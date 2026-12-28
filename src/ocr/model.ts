import type { Rect } from '../reader/annotations.ts'

export interface OcrLine extends Rect {
  text: string
  confidence: number
}
export type OcrPages = ReadonlyMap<number, OcrLine[]>

// OpenThai 2.2 OCR Text, det.yml. The detector predicts the inner part of
// each line. Trace connected regions and expand them back to the printed ink.
export function lineBoxes(map: Float32Array, width: number, height: number, border: number): Rect[] {
  const boxes: Rect[] = []
  const queue = new Int32Array(width * height)
  const visited = new Uint8Array(width * height)
  const contentWidth = width - 2 * border
  const contentHeight = height - 2 * border
  for (let i = 0; i < map.length; i++) {
    if (visited[i] || map[i]! <= .2) continue
    let left = width, top = height, right = 0, bottom = 0, total = 0, length = 1
    queue[0] = i
    visited[i] = 1
    for (let pos = 0; pos < length; pos++) {
      const pixel = queue[pos]!
      const x = pixel % width, y = Math.floor(pixel / width)
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
      total += map[pixel]!
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const next = row * width + col
          if (!visited[next] && map[next]! > .2) {
            visited[next] = 1
            queue[length++] = next
          }
        }
      }
    }
    const w = right - left, h = bottom - top
    if (w < 3 || h < 3 || total / (w * h) < .4) continue
    const grow = 1.4 * w * h / (2 * (w + h))
    const x = Math.max(0, (left - grow - border) / contentWidth)
    const y = Math.max(0, (top - grow - border) / contentHeight)
    const x2 = Math.min(1, (right + grow - border) / contentWidth)
    const y2 = Math.min(1, (bottom + grow - border) / contentHeight)
    if (x2 > x && y2 > y) boxes.push({ x, y, w: x2 - x, h: y2 - y })
    // Bound inference work on pathological textures and very dense pages.
    if (boxes.length === 512) break
  }
  return boxes
}

// Collapse repeated CTC predictions, retaining the position of each character
// for the optional old-print ๙ classifier. Class zero separates repeated letters.
export function decode(data: Float32Array, alphabet: string[], scale: number) {
  const chars: string[] = []
  const centers: number[] = []
  const steps = data.length / alphabet.length
  let sum = 0, prior = 0, start = 0
  for (let frame = 0; frame < steps; frame++) {
    const base = frame * alphabet.length
    let best = 0
    for (let j = 1; j < alphabet.length; j++) {
      if (data[base + j]! > data[base + best]!) best = j
    }
    if (best !== prior) {
      if (prior) centers.push((start + frame) / (2 * steps) * scale)
      if (best) {
        chars.push(alphabet[best]!)
        sum += data[base + best]!
        start = frame
      }
    }
    prior = best
  }
  if (prior) centers.push((start + steps) / (2 * steps) * scale)
  return { chars, centers, confidence: sum / Math.max(1, chars.length) }
}

export function canonicalText(text: string) {
  return text.normalize('NFC').replace(/ํ([่-๋]?)า/g, '$1ำ').replaceAll('เเ', 'แ')
    .replace(/([ัิ-ฺ็-๎ำ])\1+/g, '$1').replace(/\s+/g, ' ').trim()
}

// Do not overwrite the PDF's own text when the page includes a scanned figure.
export function additionalLines(lines: OcrLine[], native: Rect[]) {
  return lines.filter(line => !native.some(run => {
    const w = Math.min(line.x + line.w, run.x + run.w) - Math.max(line.x, run.x)
    const h = Math.min(line.y + line.h, run.y + run.h) - Math.max(line.y, run.y)
    return w > .45 * Math.min(line.w, run.w) && h > .45 * Math.min(line.h, run.h)
  }))
}
