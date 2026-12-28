import { describe, expect, it } from 'vitest'
import { speechLanguage, speechParts, speechText } from '../src/reader/speech.ts'

describe('speech passages', () => {
  it('joins a wrapped sentence, preserves its line positions and separates a title and a new column', () => {
    const parts = speechParts([
      { text: 'The evidence', x: 20, y: 12, height: 18 },
      { text: 'We found a signifi-', x: 20, y: 45, height: 12 },
      { text: 'cant effect. A second', x: 20, y: 61, height: 12 },
      { text: 'study follows.', x: 20, y: 77, height: 12 },
      { text: 'Another column', x: 240, y: 45, height: 12 },
    ])
    expect(parts.map(p => p.text)).toEqual(['The evidence', 'We found a significant effect.', 'A second study follows.', 'Another column'])
    expect(parts[2]!.lines).toEqual([{ at: 0, index: 2 }, { at: 9, index: 3 }])
  })
})

it('keeps English and Thai passages separate and bounds long speech without changing the words', () => {
  const english = 'A study included 2.5 million trials and revised the findings '.repeat(14).trim() + '.'
  const thai = 'ผลการศึกษาแสดงให้เห็นถึงประโยชน์ของการอ่านบทความ'.repeat(16)
  const parts = speechParts([
    { text: english, x: 25, y: 10, height: 12 },
    { text: thai.slice(0, 100), x: 25, y: 25, height: 12 },
    { text: thai.slice(100), x: 25, y: 40, height: 12 },
  ])
  expect(parts.every(p => p.text.length > 0 && p.text.length <= 180)).toBe(true)
  expect(parts.filter(p => p.lines[0]!.index === 0).map(p => p.text).join(' ')).toEqual(english)
  expect(parts.filter(p => p.lines[0]!.index > 0).map(p => p.text).join('')).toEqual(thai)
  expect(parts.every(p => !/^[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/.test(p.text))).toBe(true)
})

it('splits long single tokens without dropping text or cutting a surrogate pair', () => {
  const long = 'a'.repeat(177) + '🧪' + 'b'.repeat(320)
  const parts = speechText(long + '\n\nNext paragraph.\n')
  expect(parts.at(-1)!.text).toBe('Next paragraph.')
  expect(parts.slice(0, -1).map(item => item.text).join('')).toEqual(long)
  expect(parts.every(item => item.text.length <= 180 && item.text.isWellFormed())).toBe(true)
})

it('uses a Thai voice for Thai passages with English terms and does not read blank lines', () => {
  expect(speechLanguage('สรุปผลการศึกษาโดยใช้ PDF')).toBe('th')
  expect(speechLanguage('A report from Thailand.')).toBe('en')
  expect(speechText('   \n\n\t')).toEqual([])
  expect(speechParts([{ text: ' ', x: 0, y: 0, height: 10 }])).toEqual([])
})

it('pauses at section titles even when the document uses body-sized headings', () => {
  const parts = speechParts(['Abstract', 'What was tested?', 'Methods', 'We ran a trial.'].map((text, i) => ({
    text, x: 12, y: 12 + i * 14, height: 12,
  })))
  expect(parts.map(part => part.text)).toEqual(['Abstract', 'What was tested?', 'Methods', 'We ran a trial.'])
})
