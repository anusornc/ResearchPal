import { z } from 'zod'
import { providers, requestSchema, type Settings } from '../shared/contracts.ts'
import { noteSchema, type Note } from './annotations.ts'
import sample from './sample.json'

const preferences = requestSchema.pick({ provider: true, model: true, language: true }).extend({ auto: z.boolean() })
const preferencesKey = 'researchpal:v1:settings'
const notesKey = (hash: string) => 'researchpal:v1:notes:' + hash
export const initialSettings: Settings = { provider: 'openai', model: providers.openai.model, language: 'English', auto: true, key: '' }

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
  return result.success ? { ...result.data, key: '' } : initialSettings
}

// Whitelist the saved fields. The API key exists only in the current tab's memory.
export function savePreferences({ provider, model, language, auto }: Settings) {
  return write(preferencesKey, { provider, model, language, auto })
}

export function readNotes(hash: string, example = false): Note[] {
  const stored = noteSchema.array().safeParse(read(notesKey(hash)))
  return stored.success ? stored.data : example ? noteSchema.array().parse(sample) : []
}

export function saveNotes(hash: string, notes: Note[]) {
  return write(notesKey(hash), notes)
}
