import { toMarkdown } from './annotations.ts'
import { backupNotebook, type Identity, type Notebook } from './notebook.ts'
import { download, type Paper } from './pdf.ts'
import { readPosition } from './storage.ts'

const stem = (name: string) => name.replace(/\.pdf$/i, '')

export function exportMarkdown(name: string, { notes, bookmarks, reading }: Notebook) {
  const text = toMarkdown(name, notes, bookmarks, reading)
  download(new Blob([text], { type: 'text/markdown;charset=utf-8' }), stem(name) + ' - Highlights.md')
}

export function exportBackup(document: Identity, book: Notebook) {
  const text = backupNotebook(document, book, readPosition(document.hash, document.pages))
  download(new Blob([text], { type: 'application/json' }), stem(document.name) + ' - ResearchPal.json')
}

export async function exportAnnotated(paper: Paper, book: Notebook) {
  const { annotatedPdf } = await import('./annotatedPdf.ts')
  download(await annotatedPdf(paper.blob, paper.pdf, book), stem(paper.name) + ' - Annotated.pdf')
}
