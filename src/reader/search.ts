import { cleanText } from './annotations.ts'

export interface Match {
  page: number
  first: number
  last: number
  start: number
  end: number
}

export interface SearchHit extends Match {
  before: string
  text: string
  after: string
}

export interface SearchRun {
  str: string
  hasEOL?: boolean
}

// Search a folded copy, retaining the UTF-16 positions needed by DOM Range.
// One PDF glyph can expand into several letters, e.g. ﬁ or Thai sara am.
function fold(source: string) {
  let text = ''
  const positions: number[] = []
  for (const { 0: part, index } of source.matchAll(/\s+|./gu)) {
    if (part === '\u00ad' || part === '\u200b') continue
    let value = part
    if (/\s/u.test(part)) {
      const previous = source[index - 1] ?? ''
      const next = source[index + part.length] ?? ''
      if (part.includes('\n') && (previous === '\u00ad' ||
        (/[\u0e00-\u0e7f]/.test(previous) && /[\u0e00-\u0e7f]/.test(next)))) continue
      value = ' '
    } else {
      value = part.normalize('NFKD').toLowerCase()
    }
    text += value
    for (let i = 0; i < value.length; i++) positions.push(index)
  }
  return { text, positions }
}

export function searchPage(page: number, runs: SearchRun[], query: string, limit = 1000, firstRun = 0) {
  const target = fold(query).text.trim()
  const results: SearchHit[] = []
  if (!target || limit <= 0) return results
  let source = ''
  const offsets = runs.map(run => {
    const offset = source.length
    source += run.str + (run.hasEOL ? '\n' : '')
    return offset
  })
  const { text, positions } = fold(source)
  let run = 0
  for (let pos = text.indexOf(target); pos !== -1 && results.length < limit; pos = text.indexOf(target, pos + target.length)) {
    const start = positions[pos]!
    const final = positions[pos + target.length - 1]!
    const end = final + (source.codePointAt(final)! > 0xffff ? 2 : 1)
    while (run + 1 < offsets.length && offsets[run + 1]! <= start) run++
    const first = run
    while (run + 1 < offsets.length && offsets[run + 1]! < end) run++
    results.push({
      page, first: firstRun + first, last: firstRun + run,
      start: start - offsets[first]!, end: end - offsets[run]!,
      before: (start > 34 ? '…' : '') + source.slice(Math.max(0, start - 34), start).replace(/\s+/g, ' '),
      text: cleanText(source.slice(start, end)),
      after: source.slice(end, end + 55).replace(/\s+/g, ' ') + (end + 55 < source.length ? '…' : ''),
    })
  }
  return results
}
