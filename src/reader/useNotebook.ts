import { useCallback, useEffect, useRef, useState } from 'react'
import { providers, type Settings } from '../shared/contracts.ts'
import { sameMark, type MarkColor, type Note, type Passage } from './annotations.ts'
import { readNotes, saveNotes } from './storage.ts'
import type { Paper } from './pdf.ts'

export type RequestState = { loading?: boolean, error?: string, question?: string }

export function useNotebook(paper: Paper, message: (text: string) => void) {
  const [notes, setNotes] = useState(() => readNotes(paper.hash, paper.sample))
  const [active, setActive] = useState<string | undefined>(() => paper.sample ? notes[0]?.id : undefined)
  const [states, setStates] = useState<Record<string, RequestState>>({})
  const pending = useRef(new Map<string, AbortController>())
  const selected = notes.find(item => item.id === active)

  useEffect(() => {
    if (!saveNotes(paper.hash, notes)) message('Local storage is full or unavailable. Export your highlights before closing the paper.')
  }, [paper.hash, notes, message])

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
      const res = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ passage: note.text, provider, model, language, question }),
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'error',
      })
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
      if (!controller.signal.aborted) set({ error: 'Could not reach the local server. Check that ResearchPal is running.', question })
    } finally {
      if (pending.current.get(note.id) === controller) pending.current.delete(note.id)
    }
  }

  function highlight(selection: Passage, color: MarkColor, config: Settings) {
    const existing = notes.find(item => sameMark(item, selection))
    const note: Note = existing ?? { ...selection, id: crypto.randomUUID(), color, followUps: [] }
    if (!existing) setNotes(old => [...old, note])
    setActive(note.id)
    if (!existing && config.auto && config.key) void explain(note, config)
  }

  return { notes, selected, state: active ? states[active] : undefined, setActive, highlight, remove, restore: (note: Note) => setNotes(old => [...old, note]), update, explain, cancel, cancelAll }
}
