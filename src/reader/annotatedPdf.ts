import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber } from 'pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { exampleFor, orderNotes, type Bookmark, type Note } from './annotations.ts'
import type { Notebook } from './notebook.ts'

const paint = {
  yellow: [1, .89, .45], mint: [.58, .9, .71], blue: [.62, .84, 1], pink: [1, .67, .78],
}

function comment(note: Note) {
  const parts = [note.ocr ? 'OCR text\n' + note.text : note.text]
  if (note.memo?.trim()) parts.push('My note\n' + note.memo.trim())
  if (note.answer) parts.push((note.source || 'Explanation') + '\n' + note.answer)
  const example = exampleFor(note)
  if (example) parts.push('For example\n' + example)
  for (const turn of note.followUps) parts.push(turn.question + '\n' + turn.answer + '\n' + turn.source)
  return PDFHexString.fromText(parts.join('\n\n'))
}

// Keep existing outline destinations and append the reader's bookmarks as siblings.
function appendBookmarks(doc: PDFDocument, bookmarks: Bookmark[]) {
  if (!bookmarks.length) return
  const { context, catalog } = doc
  const name = PDFName.of
  const root = catalog.lookupMaybe(name('Outlines'), PDFDict) ?? context.obj({ Type: 'Outlines' })
  const parent = context.getObjectRef(root) ?? context.register(root)
  catalog.set(name('Outlines'), parent)
  const count = root.lookupMaybe(name('Count'), PDFNumber)?.asNumber() ?? 0
  for (const { page, label } of [...bookmarks].sort((a, b) => a.page - b.page)) {
    const item = context.obj({
      Title: PDFHexString.fromText(label.trim() || 'Page ' + page), Parent: parent,
      Dest: [doc.getPage(page - 1).ref, 'Fit'],
    })
    const ref = context.register(item)
    const last = root.lookupMaybe(name('Last'), PDFDict)
    if (last) {
      last.set(name('Next'), ref)
      item.set(name('Prev'), root.get(name('Last'))!)
    } else root.set(name('First'), ref)
    root.set(name('Last'), ref)
  }
  root.set(name('Count'), PDFNumber.of(count + bookmarks.length))
}

export async function annotatedPdf(blob: Blob, pdf: PDFDocumentProxy, notebook: Notebook) {
  const doc = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false })
  for (const note of orderNotes(notebook.notes)) {
    const page = doc.getPage(note.page - 1)
    const viewport = (await pdf.getPage(note.page)).getViewport({ scale: 1 })
    const quad: number[] = []
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity
    for (const { x, y, w, h } of note.rects) {
      // PDF.js maps viewport fractions back through crop, rotation and user units.
      for (const [u, v] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) {
        const [px, py] = viewport.convertToPdfPoint(u * viewport.width, v * viewport.height)
        quad.push(px!, py!)
        left = Math.min(left, px!)
        bottom = Math.min(bottom, py!)
        right = Math.max(right, px!)
        top = Math.max(top, py!)
      }
    }
    const annotation = doc.context.obj({
      Type: 'Annot', Subtype: 'Highlight', Rect: [left, bottom, right, top],
      QuadPoints: quad, C: paint[note.color], CA: .65, F: 4, P: page.ref,
      T: PDFHexString.fromText('ResearchPal'), Contents: comment(note),
    })
    page.node.addAnnot(doc.context.register(annotation))
  }
  appendBookmarks(doc, notebook.bookmarks)
  return new Blob([new Uint8Array(await doc.save({ updateFieldAppearances: false }))], { type: 'application/pdf' })
}
