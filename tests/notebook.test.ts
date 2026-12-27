import { expect, it } from 'vitest'
import sample from '../src/reader/sample.json'
import { noteSchema, toMarkdown } from '../src/reader/annotations.ts'
import { backupNotebook, importNotebook, findInPaper, type Notebook } from '../src/reader/notebook.ts'

const first = noteSchema.parse(sample[0])
const personal = { ...first, memo: 'My hypothesis: ทดสอบ <tag>', followUps: [
  { question: 'Any confounders?', answer: 'Prior knowledge', source: 'Test model' },
] }
const doc = { name: 'Memory.pdf', pages: 4, hash: 'a'.repeat(64) }
const book: Notebook = {
  notes: [personal], bookmarks: [{page: 3, label: 'Evidence for my review'}], active: first.id,
}
const empty: Notebook = { notes: [], bookmarks: [] }

it('exports page labels, researcher notes, full explanations and follow-ups', () => {
  const md = toMarkdown(doc.name, book.notes, book.bookmarks)
  expect(md).toContain('Page 3')
  expect(md).toContain('Evidence for my review')
  expect(md).toContain('My note')
  expect(md).toContain('ทดสอบ &lt;tag&gt;')
  expect(md).toContain(first.answer)
  expect(md).toContain('Prior knowledge')
  expect(md).toContain('Three 20-minute')
})

it('moves notes between browsers without including the source PDF, settings or key', () => {
  const unsafe = { ...book, key: 'synthetic-secret', settings: { key: 'synthetic-secret' } }
  const backup = backupNotebook({ ...doc, ...{ blob: 'private-file-data' } }, unsafe)
  expect(backup).not.toContain('synthetic-secret')
  expect(backup).not.toContain('private-file-data')
  expect(importNotebook(backup, doc, empty)).toEqual(book)
})

it('merges backups without duplicating marks or overwriting newer work', () => {
  const backup = backupNotebook(doc, book)
  const newer = {
    ...book, notes: [{ ...personal, memo: 'My new note' }],
    bookmarks: [{ page: 3, label: 'New name' }, { page: 4, label: 'Discussion' }],
  }
  expect(importNotebook(backup, doc, newer)).toEqual(newer)
  const independent = { ...newer, notes: [{ ...personal, id: 'fresh-id' }] }
  expect(importNotebook(backup, doc, independent)).toEqual(independent)
})

it('restores the reading position into a fresh notebook and fills in a missing explanation', () => {
  const position = { page: 2, fraction: .36, horizontal: .5, zoom: 1.25 }
  const raw = backupNotebook(doc, book, position)
  expect(importNotebook(raw, doc, empty)).toEqual({ ...book, position })
  const partial = { ...personal, id: 'another-id', memo: 'Keep this', answer: undefined, source: undefined, followUps: [] }
  const reopened = importNotebook(raw, doc, { notes: [partial], bookmarks: [] })
  expect(reopened).not.toHaveProperty('position')
  expect(reopened.notes).toEqual([{ ...personal, id: 'another-id', memo: 'Keep this' }])
})

it('rejects unrelated PDFs and malformed or out-of-bounds backups', () => {
  const valid = backupNotebook(doc, book)
  expect(() => importNotebook(valid, { ...doc, hash: 'b'.repeat(64) }, empty)).toThrow(/different PDF/)
  expect(() => importNotebook('broken', doc, empty)).toThrow(/valid/)
  const parsed = JSON.parse(valid)
  for (const issues of [{ version: 999 }, { bookmarks: [{page: 5, label:'Bad'}] }, { notes: [{ ...personal, page: 0 }] }]) {
    expect(() => importNotebook(JSON.stringify({ ...parsed, ...issues }), doc, empty)).toThrow()
  }
})

it('locates papers by title, bookmark, quote, memo, answer, or follow-up', () => {
  for (const query of ['memORY.pdf', 'EVIDENCE', 'concentrating', 'ทดสอบ', 'You remember more', 'confounders', 'prior knowledge', ' ']) {
    expect(findInPaper({ ...doc, ...book }, query)).toBe(true)
  }
  expect(findInPaper({ ...doc, ...book }, 'unrelated')).toBe(false)
})
