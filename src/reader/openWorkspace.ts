import { initialEntry, library, type LibraryEntry } from './library.ts'
import { openPaper, type Paper } from './pdf.ts'
import { getLastPaper, selectPaper } from './storage.ts'

export interface DocumentState {
  paper: Paper
  entry: LibraryEntry
  available: boolean
}

export interface OpenOptions {
  file?: File
  expected?: string
  startup?: boolean
}

export async function openWorkspace({ file, expected, startup }: OpenOptions, signal: AbortSignal) {
  let previous: LibraryEntry | null = null
  let warning = ''
  const hash = startup && getLastPaper()
  if (hash) {
    const last = await library.entry(hash).catch(() => undefined)
    if (last && !last.sample) {
      previous = last
      const copy = last.kept && await library.file(hash).catch(() => undefined)
      if (copy) {
        file = new File([copy], last.name, { type: 'application/pdf' })
        expected = hash
      }
    }
  }
  signal.throwIfAborted()
  let paper: Paper
  try {
    paper = await openPaper(file, signal, expected)
  } catch (error) {
    if (!startup || !file || signal.aborted) throw error
    warning = 'Could not open the saved copy. Choose the original PDF to resume.'
    paper = await openPaper(undefined, signal)
  }
  const info = { hash: paper.hash, name: paper.name, pages: paper.pdf.numPages, sample: paper.sample }
  let entry: LibraryEntry
  let available = true
  try {
    signal.throwIfAborted()
    entry = await library.visit(info)
  } catch {
    available = false
    entry = initialEntry(info)
  }
  if (signal.aborted) {
    void paper.task.destroy().catch(() => {})
    signal.throwIfAborted()
  }
  if (!paper.sample) {
    previous = null
    selectPaper(paper.hash)
  } else if (!startup) selectPaper(null)
  return { document: { paper, entry, available }, previous, warning }
}
