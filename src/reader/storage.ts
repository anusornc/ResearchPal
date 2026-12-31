import { randomId } from './identifiers.ts'
import { z } from 'zod'
import { providers, requestSchema, type Settings } from '../shared/contracts.ts'
import { noteSchema, type Note } from './annotations.ts'
import { notebookSchema, positionSchema, type Notebook, type Position } from './notebook.ts'
import sample from './sample.json'

// Keep display choices from older profiles, never a previous permission to send highlights.
const preferences = requestSchema.pick({ provider: true, model: true, language: true }).strip()
const preferencesKey = 'researchpal:v1:settings'
const notesKey = (hash: string) => 'researchpal:v1:notes:' + hash
export const initialSettings: Settings = { provider: 'openai', model: providers.openai.model, language: 'English', auto: false, key: '' }

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
  } catch {
    return null
  }
}

function write(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function readPreferences(): Settings {
  const result = preferences.safeParse(read(preferencesKey))
  return result.success ? { ...initialSettings, ...result.data } : initialSettings
}

// Whitelist the saved fields. The API key exists only in the current tab's memory.
export function savePreferences({ provider, model, language }: Settings) {
  return write(preferencesKey, { provider, model, language })
}

export function readNotes(hash: string, example = false): Note[] {
  const stored = noteSchema.array().safeParse(read(notesKey(hash)))
  return stored.success ? stored.data : example ? noteSchema.array().parse(sample) : []
}

export function saveNotes(hash: string, notes: Note[]) {
  return write(notesKey(hash), notes)
}

const positionKey = (hash: string) => 'researchpal:v1:position:' + hash
const lastPaperKey = 'researchpal:v1:last'
const pendingKey = (hash: string) => 'researchpal:v1:pending:' + hash
const pendingSchema = z.object({ id: z.string(), before: notebookSchema, after: notebookSchema })
export const defaultPosition: Position = { page: 1, fraction: 0, horizontal: .5, zoom: 'initial' }

export function readPosition(hash: string, pages: number): Position {
  const result = positionSchema.safeParse(read(positionKey(hash)))
  return result.success && result.data.page <= pages ? result.data : { ...defaultPosition }
}

export function savePosition(hash: string, position: Position) {
  return write(positionKey(hash), position)
}

export function getLastPaper(): string | null {
  const value = read(lastPaperKey)
  return typeof value === 'string' ? value : null
}

export function selectPaper(hash: string | null) {
  return write(lastPaperKey, hash)
}

function remove(key: string) {
  try { localStorage.removeItem(key) } catch { /* Storage may be disabled by the browser. */ }
}

export function removeLegacyNotes(hash: string) {
  remove(notesKey(hash))
}

export function savePending(hash: string, before: Notebook, after: Notebook) {
  const id = randomId()
  const change = pendingSchema.parse({ id, before, after })
  return write(pendingKey(hash), change) ? id : undefined
}

export function readPending(hash: string) {
  const result = pendingSchema.safeParse(read(pendingKey(hash)))
  return result.success ? result.data : undefined
}

export function clearPending(hash: string, id: string | undefined) {
  if (id && readPending(hash)?.id === id) remove(pendingKey(hash))
}

export function forgetPaper(hash: string) {
  removeLegacyNotes(hash)
  remove(pendingKey(hash))
  remove(positionKey(hash))
  if (getLastPaper() === hash) remove(lastPaperKey)
}
