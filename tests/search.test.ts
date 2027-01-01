import { describe, expect, it } from 'vitest'
import { searchPage } from '../src/reader/search.ts'

describe('Find in PDF', () => {
  it('maps case and whitespace across lines back to the original text runs', () => {
    const runs = [
      { str: 'The Meas' }, { str: 'ured  ', hasEOL: true }, { str: '' },
      { str: '  effect was small.' },
    ]
    expect(searchPage(4, runs, '  measured   EFFECT ')).toEqual([{
      page: 4, first: 0, last: 3, start: 4, end: 8,
      before: 'The ', text: 'Measured effect', after: ' was small.',
    }])
  })

  it('keeps UTF-16 offsets after a ligature, a surrogate pair and an accent', () => {
    const runs = [{ str: '📖 ﬁrst CAFÉ; café' }]
    expect(searchPage(1, runs, 'first')).toMatchObject([{ start: 3, end: 7, text: 'ﬁrst' }])
    expect(searchPage(1, runs, '📖')).toMatchObject([{ start: 0, end: 2 }])
    expect(searchPage(1, runs, 'cafe\u0301')).toMatchObject([
      { start: 8, end: 12, text: 'CAFÉ' }, { start: 14, end: 18, text: 'café' },
    ])
  })

  it('joins wrapped Thai and ignores zero-width word boundaries on OCR lines', () => {
    const runs = [{ str: 'การ\u200bเรียน', hasEOL: true }, { str: 'รู้คำศัพท์' }]
    expect(searchPage(2, runs, 'การเรียนรู้ค\u0e4d\u0e32', 20, 7)).toMatchObject([
      { page: 2, first: 7, last: 8, start: 0, end: 5 },
    ])
    expect(searchPage(2, runs, 'คำศัพท์', 20, 7)).toMatchObject([
      { first: 8, last: 8, start: 3, end: runs[1]!.str.length },
    ])
  })

  it('matches discretionary hyphens across lines, empty runs and exact run boundaries', () => {
    const runs = [{ str: '' }, { str: 'multi\u00ad', hasEOL: true }, { str: 'line' }, { str: ' after' }]
    expect(searchPage(3, runs, 'multiline')).toMatchObject([
      { first: 1, last: 2, start: 0, end: 4 },
    ])
    expect(searchPage(3, runs, 'after')).toMatchObject([{ first: 3, last: 3, start: 1, end: 6 }])
  })

  it('treats punctuation literally and returns bounded, non-overlapping previews', () => {
    const runs = [{ str: 'x'.repeat(40) + '[a.*] [a.*]' + 'y'.repeat(100) }]
    expect(searchPage(1, runs, '[a.*]', 1)).toMatchObject([{
      before: '…' + 'x'.repeat(34), text: '[a.*]', after: ' [a.*]' + 'y'.repeat(49) + '…',
    }])
    expect(searchPage(1, [{ str: 'aaaaa' }], 'aa').map(r => r.start)).toEqual([0, 2])
    expect(searchPage(1, runs, '[a.*]', 0)).toEqual([])
    expect(searchPage(1, runs, ' \u200b  ')).toEqual([])
    expect(searchPage(1, [], 'term')).toEqual([])
  })
})
