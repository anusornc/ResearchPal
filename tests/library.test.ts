import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { Library, initialEntry, journalChanges, type PaperInfo } from '../src/reader/library.ts'
import { noteSchema } from '../src/reader/annotations.ts'
import { chooseGuide, updateGuide } from '../src/reader/guides.ts'
import examples from '../src/reader/sample.json'
import { getLastPaper, readPosition, savePosition, selectPaper, saveNotes, defaultPosition } from '../src/reader/storage.ts'

const sample: PaperInfo = { hash: 'sample', name: 'Sample.pdf', pages: 4, sample: true }
const paper: PaperInfo = { hash: 'a', name: 'Methods.pdf', pages: 6, sample: false }
const notes = noteSchema.array().parse(examples)
const store = new Map<string, string>()
let db: Library
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null, removeItem: (key: string) => store.delete(key),
    setItem: (key: string, value: string) => store.set(key, value),
  })
  db = new Library(crypto.randomUUID())
})

it('migrates an existing notebook without losing the answer and identifies a renamed PDF by content', async () => {
  expect(initialEntry(sample).active).toBe(notes[0]?.id)
  saveNotes('a', notes)
  const a = await db.visit({ ...paper, ...{ blob: 'sensitive', key: 'synthetic-test-only' } })
  expect(a.notes).toEqual(notes)
  expect(a.active).toBe(notes.at(-1)?.id)
  expect(a).not.toHaveProperty('blob')
  expect(a).not.toHaveProperty('key')
  expect(await db.file('a')).toBeUndefined()
  expect(store.has('researchpal:v1:notes:a')).toBe(false)
  await db.visit({ ...paper, hash: 'b' })
  const renamed = await db.visit({ ...paper, name: 'Renamed.pdf' })
  expect(renamed.notes).toEqual(notes)
  const entries = await db.recent()
  expect(entries.map(e => e.name)).toEqual(['Renamed.pdf', 'Methods.pdf'])
  expect(entries[1]?.notes).toHaveLength(0)
})

it('does not let one tab overwrite unrelated marks or bookmarks from another tab', async () => {
  const original = await db.visit(paper)
  const other = await db.visit(paper)
  await Promise.all([
    db.save('a', original, { notes: [notes[0]!], bookmarks: [], active: notes[0]!.id }),
    db.save('a', other, { notes: [notes[1]!], bookmarks: [{ page: 4, label: 'A table' }] }),
  ])
  const current = await db.visit(paper)
  expect(current.notes).toHaveLength(2)
  expect(current.bookmarks[0]?.label).toBe('A table')
  const replacement = { ...notes[0]!, memo: 'My revision' }
  await db.save('a', current, { notes: [replacement], bookmarks: [], active: replacement.id })
  const restored = await db.visit(paper)
  expect(restored.notes).toEqual([replacement])
  expect(restored.bookmarks).toEqual([])
  expect(restored.active).toBe(replacement.id)
})

it('stores the file only by choice, and removing just the copy preserves the notes', async () => {
  const entry = await db.visit(paper)
  const file = new Blob(['controlled-fixture'], {type: 'application/pdf'})
  await db.keep('a', file)
  expect(await (await db.file('a'))?.text()).toBe('controlled-fixture')
  await db.save('a', entry, { notes, bookmarks: [] })
  expect((await db.entry('a'))?.kept).toBe(true)
  await db.keep('a', null)
  expect(await db.file('a')).toBeUndefined()
  expect((await db.visit(paper)).notes).toEqual(notes)
  await expect(db.keep('missing', file)).rejects.toThrow()
})

it('recovers an interrupted guide edit while preserving answers from other tabs and other guides', async () => {
  const initial = await db.visit(paper)
  const reading = updateGuide(chooseGuide(undefined, 'screen', 1), { decision: 'Keep' })
  const current = { ...initial, reading }
  await db.save('a', initial, current)
  const firstTab = updateGuide(reading, { step: 1, answers: [{ step: 0, text: 'First step', evidence: [] }] })
  await db.save('a', current, { ...current, reading: chooseGuide(firstTab, 'lines', 3) })
  const otherTab = updateGuide(reading, { decision: undefined, answers: [{ step: 2, text: 'Final step', evidence: [] }] })
  journalChanges('a', current, { ...current, reading: otherTab })
  const recovered = await db.visit(paper)
  expect(recovered.reading?.active).toBe('lines')
  expect(recovered.reading?.plans[1]?.line).toEqual({ page: 3, index: 0 })
  expect(recovered.reading?.plans[0]?.step).toBe(1)
  expect(recovered.reading?.plans[0]?.answers.map(a => a.text)).toEqual(['First step', 'Final step'])
  expect(recovered.reading?.plans[0]?.decision).toBeUndefined()
  expect(store.size).toBe(0)
})

it('deletes a library entry and its stored copy without restoring it from a stale tab', async () => {
  const a = await db.visit(paper)
  await db.keep('a', new Blob(['test']))
  await db.visit(sample)
  await db.visit({ ...paper, hash: 'b' })
  savePosition('a', { page: 6, fraction: .2, zoom: 2, horizontal: .5 })
  selectPaper('a')
  await db.remove('a')
  expect(await db.file('a')).toBeUndefined()
  expect(getLastPaper()).toBeNull()
  expect(readPosition('a', 6)).toEqual(defaultPosition)
  expect((await db.recent()).map(entry => entry.hash)).toEqual(['b'])
  await expect(db.save('a', a, { notes, bookmarks: [] })).rejects.toThrow()
})

it('remembers page, scroll and zoom per paper even on a quick reload, and ignores invalid positions', () => {
  const position = { page: 3, fraction: .542, zoom: 1.5, horizontal: .66 }
  savePosition('a', position)
  expect(readPosition('a', 7)).toEqual(position)
  expect(readPosition('a', 2)).toEqual(defaultPosition)
  expect(readPosition('b', 7)).toEqual(defaultPosition)
  selectPaper('b')
  expect(getLastPaper()).toBe('b')
  selectPaper(null)
  expect(getLastPaper()).toBeNull()
})

it('replays an interrupted write once and keeps only changed fields in temporary storage', async () => {
  const original = await db.visit(paper)
  const saved = { notes, bookmarks: [{page: 2, label: 'Old label'}] }
  await db.save('a', original, saved)
  const before = await db.visit(paper)
  const after = {
    ...before, key: 'synthetic-only', bookmarks: [],
    notes: before.notes.map((note, i) => i === 0 ? { ...note, memo: 'My final edit' } : note),
  }
  journalChanges('a', before, after)
  const temporary = JSON.stringify(Array.from(store.values()))
  expect(temporary).toContain('My final edit')
  expect(temporary).not.toContain('synthetic-only')
  expect(temporary).not.toContain(notes[1]!.text)
  const recovered = await db.visit(paper)
  expect(recovered.bookmarks).toEqual([])
  expect(recovered.notes).toEqual(after.notes)
  expect(store.size).toBe(0)
  const disk = await db.entry('a')
  expect(disk).toEqual(recovered)
})
