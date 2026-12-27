import { expect, it } from 'vitest'
import { cleanText, normalizeRects, orderNotes, sameMark, toMarkdown, noteSchema } from '../src/reader/annotations.ts'
import sample from '../src/reader/sample.json'

const page = { left: 50, top: 20, width: 100, height: 200 }
const notes = noteSchema.array().parse(sample)

it('maps a wrapped selection to page proportions, trimming outside edges and empty boxes', () => {
  const rects = normalizeRects([
    { left: 90, top: 30, width: 75, height: 10 },
    { left: 48, top: 50, width: 50, height: 10 },
    { left: 53, top: 53, width: 0, height: 12 },
    { left: -45, top: 40, width: 20, height: 5 },
  ], page)
  expect(rects).toEqual([{ x: .4, y: .05, w: .6, h: .05 }, { x: 0, y: .15, w: .48, h: .05 }])
  expect(normalizeRects([], { ...page, width: 0 })).toEqual([])
})

it('normalizes wrapped prose without damaging punctuation or non-Latin text', () => {
  expect(cleanText('  A\tpaper \non long-term   recall.\nทดสอบภาษาไทย  ')).toBe('A paper on long-term recall. ทดสอบภาษาไทย')
  expect(cleanText('infor\u00admation')).toBe('information')
})

it('identifies a repeated highlight after zoom but preserves distinct locations', () => {
  const a = notes[0]!
  expect(sameMark(a, { ...a, rects: [{...a.rects[0]!, x: a.rects[0]!.x + .0001}] })).toBe(true)
  expect(sameMark(a, { ...a, page: 3 })).toBe(false)
  expect(sameMark(a, { ...a, text: 'another term' })).toBe(false)
  expect(sameMark(a, { ...a, rects: [{...a.rects[0]!, x: .8}] })).toBe(false)
})

it('exports real quotes and follow-ups in reading order, never an API key or markup from the PDF', () => {
  const third = { ...notes[2]!, text: 'Unsafe <script>', answer: undefined, source: undefined }
  const first = { ...notes[0]!, followUps: [{ question: 'Why?', answer: 'It depends.', source: 'OpenAI' }] }
  const list = [third, first]
  expect(orderNotes(list).map(item => item.page)).toEqual([1, 3])
  const md = toMarkdown('Sample.pdf', list)
  expect(md.indexOf(first.text)).toBeLessThan(md.indexOf('Unsafe'))
  expect(md).toContain('Why?')
  expect(md).toContain('It depends.')
  expect(md).not.toContain('<script>')
  expect(md).not.toContain('undefined')
  expect(list[0]).toBe(third)
})
