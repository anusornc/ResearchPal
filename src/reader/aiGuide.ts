import { maxSkimChars, maxSkimSentences, type SkimCategory } from '../shared/contracts.ts'
import type { ReadingLine } from './readingLines.ts'
import { readingBlocks, sentencesOf, speechLanguage } from './speech.ts'

type SourceLine = ReadingLine & { fraction: number, page: number }
type SourceRange = { first: number, last: number, start: number, end: number }
export interface SkimSentence {
  page: number
  text: string
  fraction: number
  ranges: SourceRange[]
  ocr?: boolean
}
export interface SkimHighlight extends SkimSentence {
  id: string
  category: SkimCategory
  explanation: string
  source: string
  rank: number
}
export const categoryNames = { goal: 'Goal', method: 'Method', result: 'Result' } as const
export const categoryColors = { goal: 'yellow', method: 'blue', result: 'mint' } as const

const chars = (s: string) => s.replace(/[\s\u00ad]/g, '').length

// Preserve all text for the model. Positions are local offsets into the PDF.js
// runs, counted without whitespace because PDF spacing can come from layout.
export function collectSentences(lines: SourceLine[]) {
  const source: SkimSentence[] = []
  for (const { text, starts } of readingBlocks(lines)) {
    for (const { index, segment } of sentencesOf(text, speechLanguage(text) === 'th' ? 360 : 900)) {
      const quote = segment.trim()
      if (!quote) continue
      const from = index + segment.indexOf(quote)
      const to = from + quote.length
      const ranges: SourceRange[] = []
      let firstLine: SourceLine | undefined
      for (const item of starts) {
        if (item.at >= to) break
        const line = lines[item.index]!
        if (item.at + line.text.length <= from) continue
        const start = chars(line.text.slice(0, Math.max(0, from - item.at)))
        const end = chars(line.text.slice(0, to - item.at))
        if (start === end) continue
        firstLine ??= line
        ranges.push({ first: line.first, last: line.last, start, end })
      }
      if (firstLine) source.push({ page: firstLine.page, fraction: firstLine.fraction, text: quote, ranges,
        ...(firstLine.ocr && { ocr: true }) })
    }
  }
  return source
}

export function skimBatches(sentences: SkimSentence[]) {
  const batches: SkimSentence[][] = []
  let current: SkimSentence[] = [], size = 0
  for (const sentence of sentences) {
    if (current.length >= maxSkimSentences || size + sentence.text.length > maxSkimChars) {
      batches.push(current)
      current = []
      size = 0
    }
    current.push(sentence)
    size += sentence.text.length
  }
  if (current.length) batches.push(current)
  return batches
}
