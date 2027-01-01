import { tablet } from '../shared/platform.ts'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { notebookSchema, type Identity, type Notebook } from './notebook.ts'
import type { Progress } from './guides.ts'
import type { Sample } from './pdf.ts'
import { forgetMacFile, type PdfLink } from './macFiles.ts'
import type { OcrLine } from '../ocr/model.ts'
import { clearPending, forgetPaper, readNotes, readPending, removeLegacyNotes, savePending } from './storage.ts'

export interface PaperInfo extends Identity { sample: Sample | false }
export interface LibraryEntry extends PaperInfo, Notebook { openedAt: number, kept: boolean, linked?: boolean }

interface LibraryDB extends DBSchema {
  papers: { key: string, value: LibraryEntry, indexes: { opened: number } }
  files: { key: string, value: Blob }
  links: { key: string, value: PdfLink }
  ocr: { key: [string, number], value: { page: number, lines: OcrLine[] } }
}

// A mobile OS can reclaim a WebView without a shutdown event. Ask IndexedDB
// to flush tablet writes before resolving the transaction and clearing the journal.
const writeOptions = tablet ? { durability: 'strict' as const } : undefined

const ocrRange = (hash: string) => IDBKeyRange.bound([hash, 1], [hash, Number.MAX_SAFE_INTEGER])

export function initialEntry({ hash, name, pages, sample }: PaperInfo): LibraryEntry {
  const notes = readNotes(hash, sample === 'paper')
  return {
    hash, name, pages, sample, notes, bookmarks: [], kept: false, openedAt: Date.now(),
    active: (sample ? notes[0] : notes.at(-1))?.id,
  }
}

function mergeFields<T extends object>(latest: T, old: T, item: T) {
  const merged = { ...latest }
  for (const field of Object.keys({ ...old, ...item }) as (keyof T)[]) {
    if (item[field] === old[field]) continue
    // Replayed journal entries have lost object identity. An unchanged list
    // of linked passages must not replace a newer one from another tab.
    if (typeof item[field] === 'object' && JSON.stringify(item[field]) === JSON.stringify(old[field])) continue
    if (item[field] === undefined) delete merged[field]
    else merged[field] = item[field]
  }
  return merged
}

// Only write changes from this tab. Another tab may already have added a
// highlight, edited its memo or removed a bookmark since this view was opened.
function reconcile<T extends object>(stored: T[], before: T[], after: T[], key: (item: T) => string | number,
  merge: (latest: T, old: T, item: T) => T = mergeFields) {
  if (before === after) return stored
  const result = new Map(stored.map(item => [key(item), item]))
  const previous = new Map(before.map(item => [key(item), item]))
  for (const item of after) {
    const id = key(item)
    const old = previous.get(id)
    const latest = result.get(id)
    previous.delete(id)
    if (!old) result.set(id, item)
    else if (latest && old !== item) result.set(id, merge(latest, old, item))
  }
  for (const id of previous.keys()) result.delete(id)
  return [...result.values()]
}

function mergePlan(latest: Progress, old: Progress, item: Progress): Progress {
  const merged = mergeFields(latest, old, item)
  merged.answers = reconcile(latest.answers, old.answers, item.answers, a => a.step)
  return merged
}

function applyChanges(entry: LibraryEntry, before: Notebook, after: Notebook): LibraryEntry {
  const notes = reconcile(entry.notes, before.notes, after.notes, note => note.id)
  const bookmarks = reconcile(entry.bookmarks, before.bookmarks, after.bookmarks, b => b.page)
  const active = before.active === after.active ? entry.active : after.active
  let reading = entry.reading
  if (after.reading && after.reading !== before.reading) {
    const plans = reconcile(reading?.plans ?? [], before.reading?.plans ?? [], after.reading.plans, p => p.id, mergePlan)
    const chosen = before.reading?.active === after.reading.active ? reading?.active : after.reading.active
    reading = { plans, active: plans.find(p => p.id === chosen)?.id ?? null }
  }
  const notebook = notebookSchema.parse({ notes, bookmarks, active: notes.find(n => n.id === active)?.id, reading })
  return { ...entry, ...notebook }
}

// A navigation can cancel IndexedDB before the first read finishes. Record just
// the changed items synchronously, then discard them once the transaction commits.
export function journalChanges(hash: string, before: Notebook, after: Notebook) {
  function changed(book: Notebook, other: Notebook) {
    const notes = new Set(other.notes)
    const bookmarks = new Set(other.bookmarks)
    return {
      active: book.active,
      reading: book.reading !== other.reading ? book.reading : undefined,
      notes: book.notes.filter(n => !notes.has(n)),
      bookmarks: book.bookmarks.filter(b => !bookmarks.has(b)),
    }
  }
  return savePending(hash, changed(before, after), changed(after, before))
}

export class Library extends EventTarget {
  private name: string
  private connection?: Promise<IDBPDatabase<LibraryDB>>
  // Edge may expire a temporary grant when the last live handle is collected.
  // Retain handles used by this tab, never their file bytes. Re-read IndexedDB
  // for each open so moving or forgetting a link in another tab takes effect.
  private readonly liveLinks = new Map<string, FileSystemFileHandle>()
  // A plain file input cannot grant a durable link. Keep its File reference
  // while this reader is open, without writing a PDF copy to IndexedDB.
  private readonly sessionFiles = new Map<string, File>()
  constructor(name: string) { super(); this.name = name }

  private open() {
    this.connection ??= openDB<LibraryDB>(this.name, 3, {
      upgrade(db, previous) {
        if (previous < 1) {
          const papers = db.createObjectStore('papers', { keyPath: 'hash' })
          papers.createIndex('opened', 'openedAt')
          db.createObjectStore('files')
        }
        if (previous < 2) db.createObjectStore('ocr')
        if (previous < 3) db.createObjectStore('links')
      },
      blocked: () => { this.dispatchEvent(new Event('blocked')) },
      blocking: () => {
        void this.connection?.then(db => db.close())
        this.connection = undefined
      },
    }).catch(error => {
      this.connection = undefined
      throw error
    })
    return this.connection
  }

  async visit(info: PaperInfo): Promise<LibraryEntry> {
    const db = await this.open()
    const tx = db.transaction('papers', 'readwrite', writeOptions)
    const current = await tx.store.get(info.hash)
    const last = await tx.store.index('opened').openKeyCursor(null, 'prev')
    const pending = readPending(info.hash)
    const entry = current && pending ? applyChanges(current, pending.before, pending.after) : current ?? initialEntry(info)
    entry.openedAt = Math.max(Date.now(), (last?.key ?? 0) + 1)
    entry.name = info.name
    entry.sample = info.sample
    await Promise.all([tx.store.put(entry), tx.done])
    // Keep the old notebook available if the IndexedDB transaction fails.
    removeLegacyNotes(info.hash)
    clearPending(info.hash, pending?.id)
    return entry
  }

  async recent() {
    const entries = await (await this.open()).getAllFromIndex('papers', 'opened')
    return entries.filter(entry => !entry.sample).reverse().map(entry => {
      const pending = readPending(entry.hash)
      return pending ? applyChanges(entry, pending.before, pending.after) : entry
    })
  }

  async entry(hash: string) {
    return (await this.open()).get('papers', hash)
  }

  async file(hash: string) {
    return (await this.open()).get('files', hash)
  }

  rememberFile(hash: string, file: File) {
    this.sessionFiles.set(hash, file)
  }

  sessionFile(hash: string) {
    return this.sessionFiles.get(hash)
  }

  // Keep capabilities out of notebooks, backups and the PDF copy store.
  async original(hash: string) {
    const handle = await (await this.open()).get('links', hash)
    if (handle?.kind === 'file') this.liveLinks.set(hash, handle)
    else this.liveLinks.delete(hash)
    return handle
  }

  async link(hash: string, handle: PdfLink | null) {
    const db = await this.open()
    const tx = db.transaction(['papers', 'links'], 'readwrite', writeOptions)
    const papers = tx.objectStore('papers')
    const links = tx.objectStore('links')
    const [entry, previous] = await Promise.all([papers.get(hash), links.get(hash)])
    if (!entry) throw new Error('Paper removed from the library.')
    await Promise.all([
      handle ? links.put(handle, hash) : links.delete(hash),
      papers.put({ ...entry, linked: !!handle }),
      tx.done,
    ])
    if (handle?.kind === 'file') this.liveLinks.set(hash, handle)
    else this.liveLinks.delete(hash)
    this.sessionFiles.delete(hash)
    if (previous?.kind === 'mac-pdf' && (handle?.kind !== 'mac-pdf' || handle.id !== previous.id)) {
      await forgetMacFile(previous)
    }
  }

  async ocr(hash: string) {
    const rows = await (await this.open()).getAll('ocr', ocrRange(hash))
    return new Map(rows.map(row => [row.page, row.lines]))
  }

  async saveOcr(hash: string, page: number, lines: OcrLine[] | null) {
    const db = await this.open()
    const tx = db.transaction(['papers', 'ocr'], 'readwrite', writeOptions)
    const entry = await tx.objectStore('papers').getKey(hash)
    if (!entry) throw new Error('Paper removed from the library.')
    const store = tx.objectStore('ocr')
    await Promise.all([
      lines ? store.put({ page, lines }, [hash, page]) : store.delete([hash, page]),
      tx.done,
    ])
  }

  async clearOcr(hash: string) {
    const tx = (await this.open()).transaction('ocr', 'readwrite', writeOptions)
    await Promise.all([tx.store.delete(ocrRange(hash)), tx.done])
  }

  async keep(hash: string, file: Blob | null) {
    const db = await this.open()
    const tx = db.transaction(['papers', 'files'], 'readwrite', writeOptions)
    const papers = tx.objectStore('papers')
    const files = tx.objectStore('files')
    const entry = await papers.get(hash)
    if (!entry) throw new Error('Paper removed from the library.')
    await Promise.all([
      file ? files.put(file, hash) : files.delete(hash),
      papers.put({ ...entry, kept: !!file }),
      tx.done,
    ])
    this.sessionFiles.delete(hash)
  }

  async save(hash: string, before: Notebook, after: Notebook) {
    const db = await this.open()
    const tx = db.transaction('papers', 'readwrite', writeOptions)
    const entry = await tx.store.get(hash)
    if (!entry) throw new Error('Paper removed from the library.')
    await Promise.all([tx.store.put(applyChanges(entry, before, after)), tx.done])
  }

  async remove(hash: string) {
    const db = await this.open()
    const tx = db.transaction(['papers', 'files', 'links', 'ocr'], 'readwrite', writeOptions)
    const previous = await tx.objectStore('links').get(hash)
    await Promise.all([
      tx.objectStore('papers').delete(hash), tx.objectStore('files').delete(hash),
      tx.objectStore('links').delete(hash), tx.objectStore('ocr').delete(ocrRange(hash)), tx.done,
    ])
    this.liveLinks.delete(hash)
    this.sessionFiles.delete(hash)
    forgetPaper(hash)
    await forgetMacFile(previous)
  }
}

export const library = new Library('researchpal')
