import { z } from 'zod'
import { guideFor, type Reading } from './guides.ts'

export const colors = { yellow: 'Yellow', mint: 'Green', blue: 'Blue', pink: 'Pink' } as const
export type MarkColor = keyof typeof colors
export const colorNames = Object.keys(colors) as MarkColor[]
const fraction = z.number().min(0).max(1)
const rectSchema = z.object({ x: fraction, y: fraction, w: fraction.positive(), h: fraction.positive() })
export const noteSchema = z.object({
  id: z.string().min(1).max(128),
  page: z.number().int().positive(),
  text: z.string().min(1),
  color: z.enum(colorNames),
  rects: rectSchema.array().nonempty(),
  ocr: z.boolean().optional(),
  answer: z.string().optional(),
  memo: z.string().max(10000).optional(),
  source: z.string().optional(),
  followUps: z.array(z.object({ question: z.string(), answer: z.string(), source: z.string() })),
})
export type Note = z.infer<typeof noteSchema>
export const bookmarkSchema = z.object({ page: z.number().int().positive(), label: z.string().max(160) })
export type Bookmark = z.infer<typeof bookmarkSchema>
export type Rect = z.infer<typeof rectSchema>
export type Passage = Pick<Note, 'page' | 'text' | 'rects' | 'ocr'>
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

export function exampleFor(note: Note): string | undefined {
  if (note.source !== 'Example') return
  switch (note.id) {
    case 'example-1': return 'Three 20-minute study sessions on different days can help you recall more than one 60-minute session the night before a test.'
    case 'example-2': return 'Try recalling a new term the next day. If you remember after a little effort, the gap gave you a chance to practice retrieving it.'
    case 'example-3': return 'You might review tomorrow for a quiz next week, but leave more time between reviews for a final exam in three months.'
  }
}

export function toMarkdown(file: string, notes: Note[], bookmarks: Bookmark[] = [], reading?: Reading) {
  const content = ['# ' + escape(cleanText(file))]
  const byId = new Map(notes.map(note => [note.id, note]))
  for (const plan of reading?.plans ?? []) {
    const guide = guideFor(plan.id)
    content.push('## ' + guide.title + (plan.finished ? ' · Complete' : ' · Step ' + (plan.step + 1) + ' of ' + guide.steps.length))
    if (plan.decision) content.push('**Screening decision** ' + plan.decision)
    guide.steps.forEach((step, index) => {
      const answer = plan.answers.find(a => a.step === index)
      if (!answer || (!answer.text.trim() && !answer.evidence.some(id => byId.has(id)))) return
      content.push('### ' + step.title, escape(step.ask))
      if (answer.text.trim()) content.push(escape(answer.text.trim()))
      for (const id of answer.evidence) {
        const note = byId.get(id)
        if (note) content.push('> Page ' + note.page + (note.ocr ? ' · OCR' : '') + ' — ' + escape(cleanText(note.text)))
      }
    })
  }
  if (bookmarks.length) {
    content.push('## Bookmarks', [...bookmarks].sort((a, b) => a.page - b.page).map(b =>
      '- Page ' + b.page + (b.label ? ' — ' + escape(cleanText(b.label)) : '')
    ).join('\n'))
  }
  for (const note of orderNotes(notes)) {
    content.push('## Page ' + note.page + ' · ' + colors[note.color] + (note.ocr ? ' · OCR' : ''), '> ' + escape(cleanText(note.text)))
    if (note.memo?.trim()) content.push('**My note**', escape(note.memo.trim()))
    if (note.answer) content.push('**' + escape(note.source ?? 'Explanation') + '**', escape(note.answer))
    const example = exampleFor(note)
    if (example) content.push('**For example**', escape(example))
    for (const turn of note.followUps) {
      content.push('**' + escape(cleanText(turn.question)) + '**', escape(turn.answer) + '\n\n_' + escape(turn.source) + '_')
    }
  }
  return content.join('\n\n') + '\n'
}
