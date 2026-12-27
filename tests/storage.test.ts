import { beforeEach, expect, it, vi } from 'vitest'
import { readPreferences, savePreferences, readNotes, saveNotes, initialSettings } from '../src/reader/storage.ts'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) })
})

it('only persists display and provider preferences, never a key', () => {
  const prefs = { ...initialSettings, language: 'Thai', key: 'sensitive', auto: false } as const
  expect(savePreferences(prefs)).toBe(true)
  expect(Array.from(store.values()).join('')).not.toContain('sensitive')
  expect(readPreferences()).toEqual({ ...prefs, key: '' })
})

it('keeps notes scoped to the PDF, restores them and respects deleted samples', () => {
  const sample = readNotes('sample', true)
  expect(sample).toHaveLength(3)
  expect(saveNotes('abc', sample)).toBe(true)
  expect(readNotes('abc')).toEqual(sample)
  expect(readNotes('def')).toEqual([])
  saveNotes('sample', [])
  expect(readNotes('sample', true)).toEqual([])
})
it('rejects corrupt local records and allows an in-memory fallback when storage is blocked', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'bad JSON', setItem: () => { throw new Error('quota') } })
  expect(readPreferences()).toEqual(initialSettings)
  expect(readNotes('abc')).toEqual([])
  expect(saveNotes('abc', [])).toBe(false)
  expect(savePreferences(initialSettings)).toBe(false)
})
