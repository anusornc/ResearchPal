import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { PDFDocument } from 'pdf-lib'
import { locateSections, pageLines, type SectionMap } from '../src/reader/readingLines.ts'

const standardFontDataUrl = resolve('node_modules/pdfjs-dist/standard_fonts') + '/'

it('locates real headings and captions progressively, without indexing normal body text', async () => {
  const data = new Uint8Array(await readFile('public/spacing-effect.pdf'))
  const task = getDocument({ data, standardFontDataUrl })
  try {
    const pdf = await task.promise
    const events: SectionMap[] = []
    await locateSections(pdf, new AbortController().signal, found => events.push(found))
    const first = events[0]!
    expect(first.abstract?.[0]?.page).toBe(1)
    expect(first.figures).toHaveLength(1)
    expect(first.conclusion).toBeUndefined()
    const last = events.at(-1)!
    expect(last.figures?.map(spot => spot.page)).toEqual([1, 3])
    expect(last.conclusion?.[0]?.page).toBe(4)
    expect(last.references?.[0]?.fraction).toBeGreaterThan(last.conclusion![0]!.fraction)
    expect(last.methods).toBeUndefined()
    expect(JSON.stringify(events)).not.toContain('spacing')
    const controller = new AbortController()
    const cancel = vi.fn(() => controller.abort())
    await locateSections(pdf, controller.signal, cancel)
    expect(cancel).toHaveBeenCalledTimes(1)
    const stop = new AbortController()
    const delayed = locateSections(pdf, stop.signal, cancel)
    stop.abort()
    await delayed
    expect(cancel).toHaveBeenCalledTimes(1)
  } finally { await task.destroy() }
})

it('reads two columns down the left side first, including on a page following a scan', async () => {
  const source = await PDFDocument.create()
  source.addPage()
  const page = source.addPage([612, 792])
  page.drawText('A full-width title above the two columns of text', { x: 32, y: 740, size: 22 })
  for (let i = 0; i < 4; i++) {
    page.drawText('Left ' + i, { x: 52, y: 670 - i * 30, size: 12 })
    page.drawText('Right ' + i, { x: 325, y: 670 - i * 30, size: 12 })
  }
  const task = getDocument({ data: new Uint8Array(await source.save()), standardFontDataUrl })
  try {
    const pdf = await task.promise
    expect(await pageLines(pdf, 1)).toEqual([])
    const lines = await pageLines(pdf, 2)
    expect(lines.slice(1).map(line => line.text)).toEqual(['Left 0', 'Left 1', 'Left 2', 'Left 3', 'Right 0', 'Right 1', 'Right 2', 'Right 3'])
    expect(lines.every(line => line.page === 2 && line.fraction >= 0 && line.fraction <= 1)).toBe(true)
  } finally { await task.destroy() }
})
