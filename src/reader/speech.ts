import { cleanText } from './annotations.ts'
import { detectSection, inlineAbstract, type ReadingLine } from './readingLines.ts'

type Line = Pick<ReadingLine, 'text' | 'x' | 'y' | 'height' | 'ocr'>
type LineStart = { at: number, index: number }
export type SpeechPart = { text: string, lines: LineStart[] }

const thai = /\p{Script=Thai}/u
export function speechLanguage(text: string) {
  return thai.test(text) ? 'th' : 'en'
}

// Only suppress short, repeated marginal text in continuous narration.
// Keep the original objects so that line-guide positions remain stable.
export function narrationLines<T extends { text: string, fraction: number }>(lines: T[], adjacent: T[]) {
  const margin = (line: T) => line.fraction < .08 || line.fraction > .91
  const neighbors = adjacent.filter(margin)
  const pageNumber = /^(?:(?:page|p\.|หน้า)\s*)?\p{N}{1,5}(?:\s*(?:of|\/|จาก)\s*\p{N}{1,5})?$/iu
  const body = lines.filter(line => {
    if (!margin(line) || line.text.length > 140) return true
    if (pageNumber.test(line.text.trim())) return false
    return !neighbors.some(other => Math.abs(other.fraction - line.fraction) < .015 && other.text === line.text)
  })
  return body.length ? body : lines
}

// Some voices stop in the middle of a long utterance. Break long sentences at
// word boundaries (Thai may have no spaces), then at graphemes for long tokens.
export function* sentencesOf(text: string, limit: number) {
  const locale = speechLanguage(text)
  const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' })
  const words = new Intl.Segmenter(locale, { granularity: 'word' })
  for (const sentence of sentences.segment(text)) {
    if (sentence.segment.length <= limit) { yield sentence; continue }
    let start = 0
    for (const { index, segment } of words.segment(sentence.segment)) {
      if (index + segment.length <= start + limit) continue
      if (index > start) {
        yield { index: sentence.index + start, segment: sentence.segment.slice(start, index) }
        start = index
      }
      if (segment.length > limit) {
        for (const part of new Intl.Segmenter(locale).segment(segment)) {
          const next = index + part.index
          if (next + part.segment.length > start + limit) {
            yield { index: sentence.index + start, segment: sentence.segment.slice(start, next) }
            start = next
          }
        }
      }
    }
    yield { index: sentence.index + start, segment: sentence.segment.slice(start) }
  }
}

// macOS can phrase a whole paragraph naturally in one utterance. Keep
// browser and Android chunks short for engines that cut off long phrases.
function* phrases(text: string, mode?: 'mac') {
  if (!mode) return yield* sentencesOf(text, 180)
  let start = 0
  for (const { index, segment } of sentencesOf(text, 600)) {
    if (index > start && index + segment.length - start > 360) {
      yield { index: start, segment: text.slice(start, index) }
      start = index
    }
  }
  if (start < text.length) yield { index: start, segment: text.slice(start) }
}

export function speechText(text: string, mode?: 'mac'): SpeechPart[] {
  return text.split(/\n+/).flatMap(paragraph => Array.from(phrases(cleanText(paragraph), mode),
    ({ segment }) => ({ text: segment.trim(), lines: [] })).filter(item => item.text))
}

// Keep offsets in the original lines when rejoining a PDF's visual wraps.
export function readingBlocks(lines: Line[]) {
  const blocks: { text: string, starts: LineStart[] }[] = []
  let text = ''
  let starts: LineStart[] = []
  function flush() {
    if (text) blocks.push({ text, starts })
    text = ''
    starts = []
  }
  lines.forEach((line, index) => {
    const next = cleanText(line.text)
    if (!next) return
    const prev = lines[index - 1]
    if (prev) {
      const step = line.y - prev.y
      const size = Math.max(prev.height, line.height, 1)
      if (line.ocr !== prev.ocr || step <= 0 || step > size * 1.8 || Math.abs(line.x - prev.x) > size * 4 ||
          Math.abs(line.height - prev.height) > size * .25 || speechLanguage(prev.text) !== speechLanguage(next) ||
          (detectSection(prev.text) && !inlineAbstract(prev.text)) || detectSection(next)) flush()
    }
    if (/\p{Ll}-$/u.test(text) && /^\p{Ll}/u.test(next)) text = text.slice(0, -1)
    else if (text && !(/\p{Script=Thai}$/u.test(text) && /^\p{Script=Thai}/u.test(next))) text += ' '
    starts.push({ at: text.length, index })
    text += next
  })
  flush()
  return blocks
}

// Keep the source line of each spoken word so boundary events can move the
// temporary marker without changing the reader's saved highlights.
export function speechParts(lines: Line[], mode?: 'mac') {
  const parts: SpeechPart[] = []
  for (const { text, starts } of readingBlocks(lines)) {
    for (const { segment, index } of phrases(text, mode)) {
      const words = segment.trim()
      if (!words) continue
      const start = index + segment.indexOf(words)
      const first = starts.findLast(line => line.at <= start)!
      parts.push({ text: words, lines: [
        { at: 0, index: first.index },
        ...starts.filter(line => line.at > start && line.at < start + words.length)
          .map(line => ({ at: line.at - start, index: line.index })),
      ] })
    }
  }
  return parts
}
