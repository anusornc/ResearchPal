import { z } from 'zod'
import { bookmarkSchema, noteSchema, sameMark, type Note } from './annotations.ts'
import { guideFor, readingSchema, type Reading } from './guides.ts'

export const notebookSchema = z.object({
  notes: z.array(noteSchema),
  bookmarks: z.array(bookmarkSchema),
  active: z.string().optional(),
  reading: readingSchema.optional(),
})
export type Notebook = z.infer<typeof notebookSchema>
export interface Identity { hash: string, name: string, pages: number }
export const positionSchema = z.object({
  page: z.number().int().positive(),
  fraction: z.number().min(-1).max(1),
  horizontal: z.number().min(0).max(1),
  zoom: z.union([z.enum(['fit', 'initial']), z.number().min(.25).max(4)]),
})
export type Position = z.infer<typeof positionSchema>

const portable = notebookSchema.extend({
  format: z.literal('ResearchPal'),
  version: z.literal(1),
  position: positionSchema.optional(),
  document: z.object({
    name: z.string(), hash: z.string().regex(/^[0-9a-f]{64}$/), pages: z.number().int().positive(),
  }),
})

export function backupNotebook(document: Identity, data: Notebook, position?: Position): string {
  // Parse both the document identity and the notebook to allow only portable fields.
  const backup = portable.parse({ ...data, document, position, format: 'ResearchPal', version: 1 })
  return JSON.stringify(backup, null, 2)
}

function completeNote(current: Note, archived: Note): Note {
  const seen = new Set(current.followUps.map(turn => JSON.stringify(turn)))
  const extra = archived.followUps.filter(turn => !seen.has(JSON.stringify(turn)))
  const fillAnswer = !current.answer && archived.answer
  const fillMemo = !current.memo?.trim() && archived.memo?.trim()
  if (!fillAnswer && !fillMemo && !extra.length) return current
  return {
    ...current,
    ...(fillAnswer ? { answer: archived.answer, source: archived.source } : {}),
    ...(fillMemo ? { memo: archived.memo } : {}),
    followUps: [...current.followUps, ...extra],
  }
}

// The same highlight can have a different id when it was made on another device.
// Link imported evidence to the surviving copy, preserving the local reading step.
function mergeGuides(current: Reading | undefined, archived: Reading | undefined, links: Map<string, string>) {
  if (!archived) return current
  const plans = new Map(current?.plans.map(plan => [plan.id, plan]))
  let changed = false
  for (const plan of archived.plans) {
    const local = plans.get(plan.id)
    let edited = !local || (!local.decision && !!plan.decision)
    const answers = new Map(local?.answers.map(a => [a.step, a]))
    for (const answer of plan.answers) {
      const saved = answers.get(answer.step)
      const evidence = new Set(saved?.evidence)
      for (const id of answer.evidence) {
        const linked = links.get(id)
        if (linked) evidence.add(linked)
      }
      const text = saved?.text.trim() ? saved.text : answer.text
      if (!saved || saved.text !== text || saved.evidence.length !== evidence.size) {
        answers.set(answer.step, { step: answer.step, text, evidence: [...evidence] })
        edited = true
      }
    }
    if (edited) {
      plans.set(plan.id, { ...(local ?? plan), decision: local?.decision ?? plan.decision, answers: [...answers.values()] })
      changed = true
    }
  }
  return changed ? { active: current ? current.active : archived.active, plans: [...plans.values()] } : current
}

export function importNotebook(raw: string, document: Identity, current: Notebook): Notebook & { position?: Position } {
  let backup: z.infer<typeof portable>
  try {
    backup = portable.parse(JSON.parse(raw))
  } catch {
    throw new Error('Choose a valid ResearchPal backup (.json).')
  }
  if (backup.document.hash !== document.hash || backup.document.pages !== document.pages) {
    throw new Error('This backup belongs to a different PDF. Open the original paper first.')
  }
  if ((backup.position && backup.position.page > document.pages) ||
      backup.reading?.plans.some(plan => plan.line && plan.line.page > document.pages) ||
      backup.notes.some(n => n.page > document.pages) || backup.bookmarks.some(b => b.page > document.pages)) {
    throw new Error('The backup contains an invalid page number.')
  }
  const notes = new Map(current.notes.map(n => [n.id, n]))
  const links = new Map<string, string>()
  const byPage = Map.groupBy(current.notes, note => note.page)
  let selected = current.active
  for (const note of backup.notes) {
    const page = byPage.get(note.page) ?? []
    const match = page.find(old => sameMark(old, note))
    if (match) notes.set(match.id, completeNote(notes.get(match.id)!, note))
    else if (!notes.has(note.id)) {
      notes.set(note.id, note)
      page.push(note)
      byPage.set(note.page, page)
    } else continue
    links.set(note.id, match?.id ?? note.id)
    if (!selected && backup.active === note.id) selected = match?.id ?? note.id
  }
  const bookmarks = new Map(current.bookmarks.map(b => [b.page, b]))
  for (const bookmark of backup.bookmarks) {
    if (!bookmarks.has(bookmark.page) || (!bookmarks.get(bookmark.page)?.label && bookmark.label)) {
      bookmarks.set(bookmark.page, bookmark)
    }
  }
  const fresh = !current.notes.length && !current.bookmarks.length && !current.reading?.plans.length
  const reading = mergeGuides(current.reading, backup.reading, links)
  return {
    notes: [...notes.values()], bookmarks: [...bookmarks.values()], active: selected ?? notes.keys().next().value,
    ...(reading ? { reading } : {}),
    ...(fresh && backup.position ? { position: backup.position } : {}),
  }
}

export function findInNote(note: Note, query: string): boolean {
  const term = query.trim().toLowerCase()
  return !term || [note.text, note.memo, note.answer, ...note.followUps.flatMap(turn => [turn.question, turn.answer])]
    .some(text => text?.toLowerCase().includes(term))
}

export function findInPaper(record: Notebook & { name: string }, query: string): boolean {
  const term = query.trim().toLowerCase()
  return record.name.toLowerCase().includes(term) ||
    !!record.reading?.plans.some(plan => guideFor(plan.id).title.toLowerCase().includes(term) ||
      plan.decision?.toLowerCase().includes(term) ||
      plan.answers.some(answer => answer.text.toLowerCase().includes(term))) ||
    record.bookmarks.some(bookmark => bookmark.label.toLowerCase().includes(term)) ||
    record.notes.some(note => findInNote(note, term))
}
