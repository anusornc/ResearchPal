import { expect, it } from 'vitest'
import { degrees, PDFDocument } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { annotatedPdf } from '../src/reader/annotatedPdf.ts'
import type { Notebook } from '../src/reader/notebook.ts'

const notebook: Notebook = {
  notes: [{
    id: 'highlight-1', text: 'Evidence', page: 1, color: 'blue', memo: 'เปรียบเทียบกับงานวิจัยอื่น',
    answer: 'A helpful answer', source: 'Fixture provider',
    followUps: [{ question: 'Why?', answer: 'Because', source: 'Another model' }],
    rects: [{ x: .1, y: .2, w: .6, h: .1 }, { x: .1, y: .3, w: .2, h: .1 }],
  }],
  bookmarks: [{ page: 2, label: 'ภาคผนวก' }],
}

it('exports real PDF comments with Unicode contents, page destinations and correct cropped coordinates', async () => {
  const source = await PDFDocument.create()
  source.addPage([540, 820]).setCropBox(20, 10, 500, 800)
  source.addPage([540, 820]).setRotation(degrees(90))
  const blob = new Blob([new Uint8Array(await source.save())])
  const pdf = await getDocument({ data: await blob.arrayBuffer() }).promise
  const output = await annotatedPdf(blob, pdf, notebook)
  expect(output.type).toBe('application/pdf')
  expect(await (await pdf.getPage(1)).getAnnotations()).toHaveLength(0)
  expect(await pdf.getOutline()).toBeNull()
  const edited = await getDocument({ data: await output.arrayBuffer() }).promise
  expect(edited.numPages).toBe(2)
  const marks = await (await edited.getPage(1)).getAnnotations()
  expect(marks).toHaveLength(1)
  expect(marks[0].contentsObj.str).not.toContain('OCR text')
  expect(marks[0].subtype).toBe('Highlight')
  expect(marks[0].rect).toEqual([70, 490, 370, 650])
  for (const part of ['เปรียบเทียบ', 'A helpful answer', 'Fixture provider', 'Why?', 'Because', 'Another model']) {
    expect(marks[0].contentsObj.str).toContain(part)
  }
  const outline = await edited.getOutline()
  expect(outline?.[0]?.title).toBe('ภาคผนวก')
  expect(await edited.getPageIndex(outline![0]!.dest![0])).toBe(1)
  const twice = await annotatedPdf(output, edited, {
    notes: [{ ...notebook.notes[0]!, page: 2, ocr: true }], bookmarks: [{ page: 1, label: '' }],
  })
  const more = await getDocument({ data: await twice.arrayBuffer() }).promise
  expect((await more.getOutline())?.map(item => item.title)).toEqual(['ภาคผนวก', 'Page 1'])
  expect(await (await more.getPage(1)).getAnnotations()).toHaveLength(1)
  const rotated = await (await more.getPage(2)).getAnnotations()
  expect(rotated[0].contentsObj.str).toContain('OCR text\nEvidence')
  expect(rotated[0].rect).toEqual([108, 82, 216, 574])
  await Promise.all([pdf, edited, more].map(doc => doc.loadingTask.destroy()))
})
