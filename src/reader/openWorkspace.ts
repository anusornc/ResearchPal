import { initialEntry, library, type LibraryEntry } from './library.ts'
import { openPaper, type Paper, type Sample } from './pdf.ts'
import { getLastPaper, selectPaper } from './storage.ts'
import type { OcrPages } from '../ocr/model.ts'
import { recoverTabFile, rememberTab, tabPaper } from './tabFile.ts'
import { readLinkedFile, type Recovery } from './fileAccess.ts'
import { forgetMacFile, readMacFile, rememberMacFile, type PdfLink } from './macFiles.ts'

export interface DocumentState {
  paper: Paper
  entry: LibraryEntry
  available: boolean
  savedOcr: OcrPages
}

export interface OpenOptions {
  file?: File
  handle?: FileSystemFileHandle
  resume?: string
  expected?: string
  startup?: boolean
  sample?: Sample
  keep?: boolean
}

interface OpenResult {
  document: DocumentState | null
  previous: LibraryEntry | null
  warning: string
  recovery?: Recovery
}

export async function openWorkspace(options: OpenOptions, signal: AbortSignal): Promise<OpenResult> {
  const { handle, resume, startup, sample, keep } = options
  let linkedFile: PdfLink | undefined = handle
  let { file, expected } = options
  let previous: LibraryEntry | null = null
  let warning = ''
  const session = startup && !sample ? tabPaper() : undefined
  const hash = resume ?? (startup && !sample && (session?.hash ?? getLastPaper()))
  if (hash) {
    // An unavailable library (null) can still use this tab's File. A missing
    // entry (undefined) may have been deliberately removed in another tab.
    const last = await library.entry(hash).catch(() => null)
    if (resume && !last) throw new Error('This paper is no longer available in the library. Open its PDF again.')
    let recovery: Recovery = 'locate'
    if (last && !last.sample) {
      previous = last
      const copy = last.kept && await library.file(hash).catch(() => undefined)
      if (copy) file = new File([copy], last.name, { type: 'application/pdf' })
      if (resume && !last.kept && !last.linked) file = library.sessionFile(hash)
      if (!file && last.linked) {
        linkedFile = await library.original(hash).catch(() => undefined)
        signal.throwIfAborted()
        const result = !linkedFile ? 'locate' : linkedFile.kind === 'mac-pdf'
          ? await readMacFile(linkedFile, signal) : await readLinkedFile(linkedFile, !!resume)
        if (typeof result === 'string') {
          if (result === 'blocked') warning = 'The browser blocked read access. Choose the original PDF to reconnect it.'
          else if (result === 'locate') warning = 'The linked PDF is unavailable. Choose the original file to reconnect it.'
          else {
            recovery = 'permission'
            if (resume) warning = 'Read access is required. Allow access or choose the PDF instead.'
          }
        } else file = result
      }
    }
    if (!file && !previous?.linked && session?.token && (previous || last === null)) {
      file = await recoverTabFile(session.token).catch(() => undefined)
    }
    if (previous && !file) return { document: null, previous, warning, recovery }
    if (file) expected = hash
  }
  signal.throwIfAborted()
  let paper: Paper
  try {
    paper = await openPaper(file, signal, expected, sample)
  } catch (error) {
    if (!previous || signal.aborted) throw error
    return { document: null, previous, recovery: 'locate',
      warning: 'The PDF changed or could not be opened. Choose the original file to resume your notes.' }
  }
  const info = { hash: paper.hash, name: paper.name, pages: paper.pdf.numPages, sample: paper.sample }
  let entry: LibraryEntry
  let savedOcr: OcrPages = new Map()
  let available = true
  try {
    signal.throwIfAborted()
    entry = await library.visit(info)
    // Only associate a new location after openPaper has checked the contents.
    if (options.file && !signal.aborted) {
      try {
        linkedFile = handle ?? await rememberMacFile(options.file.name)
        if (linkedFile) {
          signal.throwIfAborted()
          await library.link(paper.hash, linkedFile)
          entry.linked = true
        }
      } catch {
        await forgetMacFile(linkedFile)
        warning = 'The PDF opened, but the browser could not remember its location. You can keep a copy in Library.'
      }
    }
    if (keep && file && !signal.aborted) {
      try {
        await library.keep(paper.hash, file)
        entry.kept = true
      } catch {
        warning = 'The PDF opened, but the browser could not save a copy. Check your storage and retry in Library.'
      }
    }
    savedOcr = await library.ocr(paper.hash).catch(() => {
      warning = 'Saved OCR text could not be loaded. Your highlights are still available.'
      return new Map()
    })
  } catch {
    available = false
    entry = initialEntry(info)
  }
  if (signal.aborted) {
    void paper.task.destroy().catch(() => {})
    signal.throwIfAborted()
  }
  if (!paper.sample) {
    if (file && available && !entry.kept && !entry.linked) library.rememberFile(paper.hash, file)
    const source = entry.linked ? (linkedFile?.kind === 'file' ? linkedFile : undefined) : file
    rememberTab(paper.hash, entry.kept ? undefined : source)
    selectPaper(paper.hash)
  } else if (!startup) {
    rememberTab()
    selectPaper(null)
  }
  return { document: { paper, entry, available, savedOcr }, previous: null, warning }
}
