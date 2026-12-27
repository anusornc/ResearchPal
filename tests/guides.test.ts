import { expect, it } from 'vitest'
import { answerFor, chooseGuide, editAnswer, guideFor, guideIds, readingSchema, recommend, updateGuide } from '../src/reader/guides.ts'
import { detectSection, groupLines } from '../src/reader/readingLines.ts'
import { backupNotebook, importNotebook, findInPaper } from '../src/reader/notebook.ts'
import { noteSchema, toMarkdown } from '../src/reader/annotations.ts'
import examples from '../src/reader/sample.json'

it('suggests different templates by purpose and time, and always offers close reading', () => {
  expect(recommend('overview', '5').id).toBe('screen')
  expect(recommend('overview', '30').id).toBe('passes')
  expect(recommend('evaluate', '15').id).toBe('figures')
  expect(recommend('evaluate', '30').id).toBe('methods')
  expect(recommend('review', '15').id).toBe('review')
  expect(recommend('detail', '5').id).toBe('lines')
  expect(guideIds.length).toBeGreaterThanOrEqual(6)
  for (const id of guideIds) {
    const guide = guideFor(id)
    expect(guide.steps.length).toBeGreaterThan(0)
    expect(guide.steps.every(step => step.ask && step.action)).toBe(true)
  }
})

it('pauses a guide, switches templates and preserves notes, evidence and reading position', () => {
  const intro = chooseGuide(undefined, 'screen', 1)
  const noted = updateGuide(intro, { step: 1, answers: [{ step: 0, text: 'Find a control group.', evidence: ['x'] }] })
  const line = chooseGuide(noted, 'lines', 4)
  const edited = updateGuide(line, { line: { page: 4, index: 12 } })
  const free = chooseGuide(edited, null, 1)
  expect(free.active).toBeNull()
  expect(chooseGuide(free, 'screen', 1).plans[0]).toEqual(noted.plans[0])
  expect(chooseGuide(free, 'lines', 1).plans[1]?.line).toEqual({ page: 4, index: 12 })
})

it('includes reading reflections in searches, Markdown and backups without leaking navigation text', () => {
  const doc = { name: 'Example.pdf', pages: 4, hash: 'f'.repeat(64) }
  const reading = updateGuide(chooseGuide(undefined, 'review', 1), {
    answers: [{ step: 0, text: 'Compare with field notes', evidence: [] }], step: 1,
  })
  const book = { notes: [], bookmarks: [], reading }
  const backup = backupNotebook(doc, book)
  expect(importNotebook(backup, doc, { notes: [], bookmarks: [] }).reading).toEqual(reading)
  expect(findInPaper({ ...book, name: doc.name }, 'field notes')).toBe(true)
  const md = toMarkdown(doc.name, [], [], reading)
  expect(md).toContain('Literature review')
  expect(md).toContain('Compare with field notes')
  const invalid = updateGuide(chooseGuide(reading, 'lines', 1), { line: { page: 7, index: 10 } })
  expect(() => importNotebook(backupNotebook(doc, { ...book, reading: invalid }), doc, book)).toThrow()
})

it('remaps evidence to an existing local mark and keeps the local decision, answer and step', () => {
  const doc = { name: 'A paper.pdf', pages: 4, hash: 'b'.repeat(64) }
  const localMark = noteSchema.parse(examples[0])
  const saved = updateGuide(chooseGuide(undefined, 'screen', 1), {
    step: 2, decision: 'Keep', finished: true,
    answers: [{ step: 0, text: 'Original thought', evidence: ['foreign', 'deleted'] },
      { step: 2, text: 'A finding to revisit.', evidence: [] }],
  })
  const backup = backupNotebook(doc, { notes: [{ ...localMark, id: 'foreign' }], bookmarks: [], reading: saved })
  const current = updateGuide(chooseGuide(undefined, 'screen', 1), {
    step: 1, decision: 'Revisit', answers: [{ step: 0, text: 'Newer thought', evidence: [] }],
  })
  const local = { notes: [localMark], bookmarks: [], reading: current }
  const merged = importNotebook(backup, doc, local)
  expect(merged.notes).toHaveLength(1)
  expect(merged.reading?.plans[0]).toMatchObject({ step: 1, finished: false, decision: 'Revisit',
    answers: [{ step: 0, text: 'Newer thought', evidence: [localMark.id] },
      { step: 2, text: 'A finding to revisit.', evidence: [] }] })
  expect(importNotebook(backup, doc, merged)).toEqual(merged)
  const md = toMarkdown(doc.name, merged.notes, merged.bookmarks, merged.reading)
  expect(md).toContain('> Page 1')
  expect(md).toContain('Revisit')
  expect(md).not.toContain('Original thought')
  expect(findInPaper({ ...merged, name: doc.name }, 'quick screen')).toBe(true)
})

it('validates imported guide state and clears blank reflections without deleting other answers', () => {
  const lines = chooseGuide(undefined, 'lines', 1)
  const plan = lines.plans[0]!
  const answer = { step: 0, evidence: ['x'], text: 'A question' }
  expect(answerFor(plan)).toEqual({ step: 0, evidence: [], text: '' })
  expect(editAnswer({ ...plan, answers: [answer] }, { text: '', evidence: [] })).toEqual({ answers: [] })
  expect(editAnswer(plan, { text: 'New question' }).answers[0]?.text).toBe('New question')
  for (const invalid of [
    { line: undefined }, { line: { page: 0, index: 0 } }, { step: 1 }, { decision: 'Keep' },
    { answers: [answer, answer] }, { answers: [{ ...answer, evidence: ['x', 'x'] }] },
    { answers: [{ ...answer, step: 2 }] },
  ]) expect(readingSchema.safeParse({ ...lines, plans: [{ ...plan, ...invalid }] }).success).toBe(false)
  expect(readingSchema.safeParse({ active: 'review', plans: [] }).success).toBe(false)
  expect(readingSchema.safeParse({ active: 'lines', plans: [plan, plan] }).success).toBe(false)
})

it.each([
  ['Abstract', 'abstract'], ['1. Introduction', 'intro'], ['2.3 Materials and Methods', 'methods'],
  ['III. RESULTS', 'results'], ['Table 3. Measured outcomes', 'figures'],
  ['5.1 Limits of the evidence', 'limits'], ['6 Conclusion', 'conclusion'],
  ['บทคัดย่อ', 'abstract'], ['วิธีดำเนินการวิจัย', 'methods'], ['ผลการวิจัย', 'results'],
  ['รูปที่ ๑ ผลการทดลอง', 'figures'], ['เอกสารอ้างอิง', 'references'],
  ['บทที่ ๓ วิธีดำเนินการวิจัย', 'methods'], ['บทนํา', 'intro'], ['4.Results', 'results'],
  ['3.1. Study design', 'methods'], ['IV. Discussion and Conclusions', 'conclusion'],
  ['Figure 1 shows the study population.', undefined],
  ['The results of Table 3 are discussed.', undefined], ['Methods can differ between studies.', undefined],
] as const)('recognizes the section for %s using local headings', (text, section) => {
  expect(detectSection(text)).toBe(section)
})

it('joins split text runs, separates columns and keeps PDF.js span indices for navigation', () => {
  const input = [
    { text: 'Hello', x: 10, y: 30, width: 26, height: 12, end: false },
    { text: ' ', x: 36, y: 30, width: 3, height: 0, end: false },
    { text: 'world', x: 39, y: 30, width: 25, height: 12, end: false },
    { text: 'Other column', x: 320, y: 30, width: 65, height: 12, end: true },
    { text: 'Another line', x: 10, y: 52, width: 62, height: 12, end: true },
  ]
  const lines = groupLines(input)
  expect(lines).toHaveLength(3)
  expect(lines[0]).toMatchObject({ text: 'Hello world', first: 0, last: 2 })
  expect(lines[1]?.first).toBe(3)
  expect(groupLines([])).toEqual([])
})
