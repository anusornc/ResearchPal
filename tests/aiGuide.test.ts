import { expect, it } from 'vitest'
import { collectSentences, skimBatches } from '../src/reader/aiGuide.ts'
import { maxSkimChars, maxSkimSentences, skimRequestSchema } from '../src/shared/contracts.ts'
import type { ReadingLine } from '../src/reader/readingLines.ts'

function lines(...rows: string[]) {
  return rows.map((text, index) => ({
    text, x: 48, y: 100 + index * 16, height: 12, width: 400, first: index, last: index, end: text.length,
    fraction: index / 100, page: 1,
  } satisfies ReadingLine & { fraction: number, page: number }))
}

it('keeps the full text for the AI and maps a wrapped sentence to its precise source positions', () => {
  const lead = 'A line with no research keywords. '
  const finding = 'The results showed a signifi-'
  const end = 'cant improvement in recall.'
  const source = lines('Abstract', lead + finding, end, 'We randomly assigned 40 volunteers.', 'References')
  const sentences = collectSentences(source)
  expect(sentences.map(s => s.text)).toEqual(['Abstract', lead.trim(), 'The results showed a significant improvement in recall.',
    'We randomly assigned 40 volunteers.', 'References'])
  expect(sentences[2]?.ranges).toEqual([
    { first: 1, last: 1, start: lead.replaceAll(' ', '').length, end: (lead + finding).replaceAll(' ', '').length },
    { first: 2, last: 2, start: 0, end: end.replaceAll(' ', '').length },
  ])
  expect(sentences[2]?.fraction).toBe(.01)
})

it('respects column changes, OCR and Thai text without sentence punctuation', () => {
  const thai = 'ผลการวิจัยพบว่านักเรียนสามารถจำคำศัพท์ได้ดีขึ้น'
  const rows = lines('Research study', ...Array.from({ length: 18 }, () => thai), 'The next column begins here.')
    .map((line, i) => ({ ...line, ocr: i > 0 && i < 19 }))
  rows[19]!.x = 400
  rows[19]!.y = 80
  const items = collectSentences(rows)
  expect(items.filter(i => i.ocr).map(i => i.text).join('')).toBe(thai.repeat(18))
  expect(items.at(-1)?.text).toBe('The next column begins here.')
  expect(items.every(i => i.text.length <= 900)).toBe(true)
  expect(collectSentences([])).toEqual([])
})

it('groups several pages into bounded requests without omitting or duplicating text', () => {
  const source = Array.from({ length: 12 }, (_, i) =>
    collectSentences(lines('A complete sentence about studying. '.repeat(85).trim()).map(row => ({ ...row, page: i + 1 })))
  ).flat()
  const batches = skimBatches(source)
  expect(batches.length).toBeGreaterThan(1)
  expect(batches.flat()).toEqual(source)
  expect(batches[0]?.some(s => s.page === 2)).toBe(true)
  for (const batch of batches) {
    expect(batch.length).toBeLessThanOrEqual(maxSkimSentences)
    expect(batch.map(i => i.text).join('').length).toBeLessThanOrEqual(maxSkimChars)
    expect(skimRequestSchema.safeParse({
      model: 'test', provider: 'openai', language: 'English', sentences: batch.map(({ page, text }) => ({ page, text })),
    }).success).toBe(true)
  }
  expect(skimBatches([])).toEqual([])
})
