import { aiRequest } from './aiRequest.ts'
import { randomId } from './identifiers.ts'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { providers, type Settings } from '../shared/contracts.ts'
import { sameMark, type MarkColor, type Note, type Passage } from './annotations.ts'
import { journalChanges, library, type LibraryEntry } from './library.ts'
import { clearPending } from './storage.ts'
import { importNotebook, type Notebook } from './notebook.ts'

export type RequestState = { loading?: boolean, error?: string, question?: string }

export type SaveStatus = 'saving' | 'saved' | 'failed'

function useAutosave(initial: LibraryEntry, data: Notebook, available: boolean) {
  const [status, setStatus] = useState<SaveStatus>(available ? 'saved' : 'failed')
  const saved = useRef<Notebook>(initial)
  const previous = useRef(data)
  const queue = useRef(Promise.resolve())
  useLayoutEffect(() => {
    if (!available || previous.current === data) return
    previous.current = data
    const pending = journalChanges(initial.hash, saved.current, data)
    let latest = true
    setStatus('saving')
    // Keep the last successful snapshot as the base, including after a failed write.
    queue.current = queue.current.then(async () => {
      try {
        await library.save(initial.hash, saved.current, data)
        saved.current = data
        clearPending(initial.hash, pending)
        if (latest) setStatus('saved')
      } catch {
        if (latest) setStatus('failed')
      }
    })
    return () => { latest = false }
  }, [initial.hash, data, available])
  return status
}

export function useNotebook(initial: LibraryEntry, available: boolean, message: (text: string) => void) {
  const [notes, setNotes] = useState(initial.notes)
  const [bookmarks, setBookmarks] = useState(initial.bookmarks)
  const [active, setActive] = useState(initial.active)
  const [reading, setReading] = useState(initial.reading)
  const data = useMemo(() => ({ notes, bookmarks, active, reading }), [notes, bookmarks, active, reading])
  const status = useAutosave(initial, data, available)
  const [states, setStates] = useState<Record<string, RequestState>>({})
  const pending = useRef(new Map<string, AbortController>())
  const selected = notes.find(item => item.id === active)

  function toggleBookmark(page: number) {
    const existing = bookmarks.find(b => b.page === page)
    setBookmarks(items => existing ? items.filter(b => b.page !== page) : [...items, { page, label: '' }])
    message(existing ? 'Bookmark removed from page ' + page + '.' : 'Page ' + page + ' bookmarked.')
  }

  function renameBookmark(page: number, label: string) {
    setBookmarks(items => items.map(b => b.page === page ? { ...b, label: label.trim() } : b))
  }

  function importBackup(text: string) {
    try {
      const merged = importNotebook(text, initial, data)
      const changed = merged.reading !== reading || merged.notes.some((n, i) => n !== notes[i]) ||
        merged.bookmarks.some((b, i) => b !== bookmarks[i])
      setNotes(merged.notes)
      setBookmarks(merged.bookmarks)
      setActive(merged.active)
      setReading(merged.reading)
      message(changed ? 'Backup imported. Existing notes and bookmarks were kept.' : 'All items are already in this notebook.')
      return merged
    } catch (error) {
      message(error instanceof Error ? error.message : 'Could not read this backup.')
    }
  }

  const cancelAll = useCallback(() => {
    for (const controller of pending.current.values()) controller.abort()
    pending.current.clear()
    setStates({})
  }, [])
  useEffect(() => () => {
    for (const controller of pending.current.values()) controller.abort()
  }, [])

  function update(id: string, change: (note: Note) => Note) {
    setNotes(old => old.map(item => item.id === id ? change(item) : item))
  }

  function cancel(id: string) {
    pending.current.get(id)?.abort()
    pending.current.delete(id)
    setStates(old => ({ ...old, [id]: {} }))
  }

  function remove(id: string) {
    cancel(id)
    setNotes(old => old.filter(note => note.id !== id))
    setActive(prev => prev === id ? undefined : prev)
  }

  async function explain(note: Note, config: Settings, question?: string) {
    const { key, provider, model, language } = config
    if (!key || pending.current.has(note.id)) return
    const controller = new AbortController()
    pending.current.set(note.id, controller)
    const set = (state: RequestState) => setStates(old => ({ ...old, [note.id]: state }))
    set({ loading: true, question })
    try {
      const body = { passage: note.text, provider, model, language, question }
      const res = await aiRequest(body, key, controller.signal)
      const result = await res.json()
      if (controller.signal.aborted) return
      if (!res.ok || typeof result.answer !== 'string' || !result.answer.trim()) {
        set({ error: result.error || 'No explanation was returned. Try again.', question })
        return
      }
      const answer: string = result.answer
      const source = providers[provider].name + ' · ' + model
      update(note.id, old => question
        ? { ...old, followUps: [...old.followUps, { question, answer, source }] }
        : { ...old, answer, source })
      set({})
    } catch {
      if (!controller.signal.aborted) set({ error: 'Could not reach the explanation service. Please try again.', question })
    } finally {
      if (pending.current.get(note.id) === controller) pending.current.delete(note.id)
    }
  }

  function saveSkim(note: Note) {
    const existing = notes.find(item => sameMark(item, note))
    if (!existing) setNotes(old => [...old, note])
    else if (!existing.answer) update(existing.id, item => ({ ...item, answer: note.answer, source: note.source }))
    setActive(existing?.id ?? note.id)
    message(existing?.answer ? 'Already saved. Your original explanation was kept.' : 'Saved to Highlights.')
  }

  function highlight(selection: Passage, color: MarkColor, config: Settings) {
    const existing = notes.find(item => sameMark(item, selection))
    const note: Note = existing ?? { ...selection, id: randomId(), color, followUps: [] }
    if (!existing) setNotes(old => [...old, note])
    setActive(note.id)
    if (!existing && config.auto && config.key) void explain(note, config)
  }

  return {
    data, notes, bookmarks, reading, setReading, selected, status, state: active ? states[active] : undefined,
    setActive, highlight, remove, restore: (note: Note) => setNotes(old => [...old, note]),
    update, explain, cancel, cancelAll, toggleBookmark, renameBookmark, importBackup,
    saveSkim,
  }
}
