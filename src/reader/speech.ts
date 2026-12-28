import { cleanText } from './annotations.ts'
import { detectSection, type ReadingLine } from './readingLines.ts'

type Line = Pick<ReadingLine, 'text' | 'x' | 'y' | 'height'>
type LineStart = { at: number, index: number }
export type SpeechPart = { text: string, lines: LineStart[] }

const thai = /\p{Script=Thai}/u
export function speechLanguage(text: string) {
  return thai.test(text) ? 'th' : 'en'
}

// Some voices stop in the middle of a long utterance. Break long sentences at
// word boundaries (Thai may have no spaces), then at graphemes for long tokens.
function* phrases(text: string) {
  const locale = speechLanguage(text)
  const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' })
  const words = new Intl.Segmenter(locale, { granularity: 'word' })
  const limit = 180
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

export function speechText(text: string): SpeechPart[] {
  return text.split(/\n+/).flatMap(paragraph => Array.from(phrases(cleanText(paragraph)),
    ({ segment }) => ({ text: segment.trim(), lines: [] })).filter(item => item.text))
}

// Keep the source line of each spoken word so boundary events can move the
// temporary marker without changing the reader's saved highlights.
export function speechParts(lines: Line[]) {
  const parts: SpeechPart[] = []
  let text = ''
  let starts: LineStart[] = []
  function flush() {
    for (const { segment, index } of phrases(text)) {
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
      if (step <= 0 || step > size * 1.8 || Math.abs(line.x - prev.x) > size * 4 ||
          Math.abs(line.height - prev.height) > size * .25 || speechLanguage(prev.text) !== speechLanguage(next) ||
          detectSection(prev.text) || detectSection(next)) flush()
    }
    if (/\p{Ll}-$/u.test(text) && /^\p{Ll}/u.test(next)) text = text.slice(0, -1)
    else if (text && !(/\p{Script=Thai}$/u.test(text) && /^\p{Script=Thai}/u.test(next))) text += ' '
    starts.push({ at: text.length, index })
    text += next
  })
  flush()
  return parts
}
