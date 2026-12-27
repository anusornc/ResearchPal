import { z } from 'zod'

export const colors = { yellow: 'Yellow', mint: 'Green', blue: 'Blue', pink: 'Pink' } as const
export type MarkColor = keyof typeof colors
export const colorNames = Object.keys(colors) as MarkColor[]
const fraction = z.number().min(0).max(1)
const rectSchema = z.object({ x: fraction, y: fraction, w: fraction.positive(), h: fraction.positive() })
export const noteSchema = z.object({
  id: z.string(),
  page: z.number().int().positive(),
  text: z.string().min(1),
  color: z.enum(colorNames),
  rects: rectSchema.array().nonempty(),
  answer: z.string().optional(),
  source: z.string().optional(),
  followUps: z.array(z.object({ question: z.string(), answer: z.string(), source: z.string() })),
})
export type Note = z.infer<typeof noteSchema>
export type Rect = z.infer<typeof rectSchema>
export type Passage = Pick<Note, 'page' | 'text' | 'rects'>
type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

export function normalizeRects(boxes: Box[], page: Box): Rect[] {
  if (page.width <= 0 || page.height <= 0) return []
  const rects: Rect[] = []
  for (const box of boxes) {
    const x = Math.max(box.left, page.left), y = Math.max(box.top, page.top)
    const w = Math.min(box.left + box.width, page.left + page.width) - x
    const h = Math.min(box.top + box.height, page.top + page.height) - y
    if (w < .2 || h < .2) continue
    rects.push({ x: (x - page.left) / page.width, y: (y - page.top) / page.height, w: w / page.width, h: h / page.height })
  }
  return rects
}

export function cleanText(text: string) {
  return text.replaceAll('\u00ad', '').replace(/\s+/g, ' ').trim()
}

export function sameMark(a: Passage, b: Passage) {
  const first = a.rects[0]!, other = b.rects[0]!
  return a.page === b.page && a.text === b.text && Math.abs(first.x - other.x) < .008 && Math.abs(first.y - other.y) < .008
}

export function orderNotes(notes: Note[]) {
  return [...notes].sort((a, b) => a.page - b.page || a.rects[0]!.y - b.rects[0]!.y || a.rects[0]!.x - b.rects[0]!.x)
}

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/[\\[\]!*_#\x60]/g, '\\$&')

export function toMarkdown(file: string, notes: Note[]) {
  const content = ['# ' + escape(cleanText(file))]
  for (const note of orderNotes(notes)) {
    content.push('## Page ' + note.page + ' · ' + colors[note.color], '> ' + escape(cleanText(note.text)))
    if (note.answer) content.push('**' + escape(note.source ?? 'Explanation') + '**', escape(note.answer))
    for (const turn of note.followUps) {
      content.push('**' + escape(turn.question) + '**', escape(turn.answer) + '\n\n_' + escape(turn.source) + '_')
    }
  }
  return content.join('\n\n') + '\n'
}
