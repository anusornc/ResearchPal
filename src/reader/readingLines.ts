import type { PDFDocumentProxy } from 'pdfjs-dist'
import { cleanText } from './annotations.ts'
import type { Section } from './guides.ts'
import type { OcrLine, OcrPages } from '../ocr/model.ts'

interface TextRun {
  text: string, x: number, y: number, width: number, height: number, end: boolean
}
export interface ReadingLine {
  text: string, x: number, y: number, width: number, height: number,
  first: number, last: number, end: number, ocr?: boolean
}

// Keep the original PDF.js indices so a focus marker can use the rendered text
// layer. A wide gap on the same baseline is usually a new column or table cell.
export function groupLines(runs: TextRun[]) {
  const lines: ReadingLine[] = []
  let line: ReadingLine | undefined
  let space = false
  runs.forEach(({ text, x, y, width, height, end }, index) => {
    const words = cleanText(text)
    if (words) {
      const gap = line ? x - line.x - line.width : 0
      const unit = Math.max(height, line?.height ?? 0, 1)
      if (!line || Math.abs(y - line.y) > unit * .4 || gap > unit * 2.8 || x + width < line.x - unit) {
        line = { text: words, x, y, width, height, first: index, last: index, end: text.length }
        lines.push(line)
      } else {
        const right = Math.max(line.x + line.width, x + width)
        line.x = Math.min(x, line.x)
        line.width = right - line.x
        line.last = index
        line.end = text.length
        line.text += (space || /^\s/.test(text) || gap > unit * .2 ? ' ' : '') + words
      }
    }
    space = /\s$/.test(text)
    if (end) { line = undefined; space = false }
  })
  return lines
}

function readingOrder<T extends { x: number, y: number, width: number }>(lines: T[], width: number) {
  const middle = width / 2
  const across = (line: T) => line.x < middle - 4 && line.x + line.width > middle + 4
  const right = (line: T) => line.x >= middle - 4
  const sorted = [...lines].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)
  const result: T[] = []
  let block: T[] = []
  function flush() {
    const leftColumn = block.filter(line => !right(line))
    const rightColumn = block.filter(right)
    if (leftColumn.length >= 3 && rightColumn.length >= 3) result.push(...leftColumn, ...rightColumn)
    else result.push(...block)
    block = []
  }
  for (const line of sorted) {
    if (across(line)) { flush(); result.push(line) }
    else block.push(line)
  }
  flush()
  return result
}

export function orderRecognized(lines: OcrLine[]) {
  return readingOrder(lines.map(line => ({
    line, x: line.x * 1000, y: (line.y + line.h / 2) * 250, width: line.w * 1000,
  })), 1000).map(item => item.line)
}

export async function pageLines(pdf: PDFDocumentProxy, page: number, recognized?: OcrLine[]) {
  const docPage = await pdf.getPage(page)
  const view = docPage.getViewport({ scale: 1 })
  const { items } = await docPage.getTextContent()
  const runs: TextRun[] = []
  for (const item of items) {
    if (!('str' in item)) continue
    const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5])
    runs.push({ text: item.str, x: x!, y: y!, width: item.width * view.userUnit, height: item.height * view.userUnit, end: item.hasEOL })
  }
  const lines = groupLines(runs)
  recognized?.forEach(({ text, x, y, w, h }, index) => {
    const run = runs.length + index
    lines.push({
      text, x: x * view.width, y: (y + h) * view.height, width: w * view.width, height: h * view.height,
      first: run, last: run, end: text.length, ocr: true,
    })
  })
  return readingOrder(lines, view.width).map((line, index) => ({
    ...line, page, index, start: 0, fraction: Math.min(1, Math.max(0, (line.y - line.height) / view.height)),
  }))
}

const headings: Record<Section, RegExp> = {
  abstract: /^(?:abstract|summary|บทคัดย่อ)(?:$|[\s]*[:—–-]\s*)/i,
  intro: /^(?:introduction|background|introduction and background|overview|บทนำ|ความเป็นมาและความสำคัญของปัญหา)$/i,
  methods: /^(?:(?:materials? (?:and|&) |research |experimental |study )?(?:methods?|methodology|design)|methods? and materials?|approach|experimental setup|วิธี(?:ดำเนิน)?การวิจัย|ระเบียบวิธีวิจัย|วิธีการศึกษา)$/i,
  results: /^(?:results?|findings|evaluation|experimental results|results? (?:and|&) discussion|ผลการวิจัย|ผลการศึกษา|ผลการทดลอง)$/i,
  figures: /^(?:(?:fig(?:ure)?\.?|table)\s*[A-Z]?\d+(?!\d|\s+(?:shows?|illustrates?|summari[sz]es?|presents?|reports?|depicts?|is|was)\b)|(?:ภาพ|รูป|ตาราง)(?:ที่)?\s*[๐-๙0-9]+)/i,
  limits: /^(?:limitations?(?: (?:of (?:this|the) study|and future work))?|limits of the evidence|threats to validity|ข้อจำกัด(?:ของการวิจัย)?)$/i,
  discussion: /^(?:discussion|general discussion|discussion and implications|อภิปรายผล(?:การวิจัย)?)$/i,
  conclusion: /^(?:conclusions?(?: (?:and|&) (?:future work|discussion|outlook|recommendations))?|concluding remarks|(?:summary|discussion) (?:and|&) conclusions?|สรุป(?:ผล)?(?:การวิจัย)?(?:และข้อเสนอแนะ)?)$/i,
  references: /^(?:references|bibliography|works cited|เอกสารอ้างอิง|บรรณานุกรม)$/i,
}

export function inlineAbstract(text: string) {
  return text.match(/^(?:abstract|summary|บทคัดย่อ)\s*[:—–-]\s*(?=\S)/i)?.[0] ?? ''
}

export function detectSection(text: string): Section | undefined {
  const title = cleanText(text).normalize('NFC').replaceAll('\u0e4d\u0e32', 'ำ')
    .replace(/^(?:บทที่\s*)?(?:[\d๐-๙]+(?:\.[\d๐-๙]+)*|[IVX]+)(?:[.)]\s*|\s+)/i, '')
    .replace(/[.:]+$/, '').trim()
  return (Object.keys(headings) as Section[]).find(key => headings[key].test(title))
}

export type SectionSpot = { page: number, fraction: number }
export type SectionMap = Partial<Record<Section, SectionSpot[]>>

export async function locateSections(pdf: PDFDocumentProxy, signal: AbortSignal, report: (found: SectionMap) => void, ocr?: OcrPages) {
  const found: SectionMap = {}
  for (let page = 1; page <= pdf.numPages; page++) {
    if (signal.aborted) return
    const lines = await pageLines(pdf, page, ocr?.get(page)).catch(() => [])
    if (signal.aborted) return
    let changed = false
    for (const line of lines) {
      const kind = detectSection(line.text)
      if (!kind) continue
      const prior = found[kind] ?? []
      if (prior.length >= 20 || prior.some(item => item.page === page && Math.abs(item.fraction - line.fraction) < .01)) continue
      found[kind] = [...prior, { page, fraction: line.fraction }]
      changed = true
    }
    if (changed) report({ ...found })
  }
}
