import { documentHash, randomId } from '../src/reader/identifiers.ts'
import { describe, expect, test, vi } from 'vitest'
import { CapacitorHttp } from '@capacitor/core'
import { Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { explainOnDevice, shareExport } from '../src/tablet/native.ts'

vi.mock('@capacitor/core', () => ({ CapacitorHttp: { request: vi.fn() } }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: vi.fn(), appendFile: vi.fn(), rmdir: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))

const input = { provider: 'openai', model: 'model', language: 'English', passage: 'A selected passage.' } as const
const key = 'synthetic-tablet-test'

describe('tablet transport', () => {
  test('only the validated excerpt goes to the fixed provider over native HTTP', async () => {
    vi.mocked(CapacitorHttp.request).mockResolvedValueOnce({
      data: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Answer' }] }] },
      headers: {}, status: 200, url: '',
    })
    const response = await explainOnDevice(input, key, new AbortController().signal)
    expect(await response.json()).toEqual({ answer: 'Answer' })
    const request = vi.mocked(CapacitorHttp.request).mock.calls[0]![0]
    expect(request).toMatchObject({
      url: 'https://api.openai.com/v1/responses', method: 'POST', disableRedirects: true,
      headers: { Authorization: 'Bearer ' + key }, data: { store: false },
    })
    expect(JSON.parse(request.data.input)).toEqual({ passage: input.passage })
    expect(JSON.stringify(request.data)).not.toContain(key)
  })

  test('rejects extra fields, invalid keys and cancelled requests before sending', async () => {
    vi.clearAllMocks()
    const signal = new AbortController().signal
    expect((await explainOnDevice({ ...input, filename: 'private' }, key, signal)).ok).toBe(false)
    expect((await explainOnDevice(input, 'invalid key', signal)).ok).toBe(false)
    await expect(explainOnDevice(input, key, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
    expect(CapacitorHttp.request).not.toHaveBeenCalled()
  })

  test('discards provider errors including echoed secrets', async () => {
    vi.mocked(CapacitorHttp.request).mockResolvedValueOnce({ data: key, headers: {}, status: 401, url: '' })
    const response = await explainOnDevice(input, key, new AbortController().signal)
    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain(key)
  })

  test('uses a safe temporary path and shares the complete binary in bounded chunks', async () => {
    vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: 'file:///cache/paper.pdf' })
    const bytes = new Uint8Array(1024 * 1024 + 11).fill(234)
    await shareExport(new Blob([bytes]), '../paper.pdf')
    const first = vi.mocked(Filesystem.writeFile).mock.calls[0]![0]
    expect(first.path).toMatch(/^exports\/[a-f0-9-]+\/paper.pdf$/)
    const chunks = [first, ...vi.mocked(Filesystem.appendFile).mock.calls.map(([part]) => part)]
    expect(chunks.length).toBeGreaterThan(1)
    const copy = Buffer.concat(chunks.map(part => Buffer.from(String(part.data), 'base64')))
    expect(copy.equals(bytes)).toBe(true)
    expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/paper.pdf'] }))
  })
})

test('custom scheme web views use the same document ID as the browser', async () => {
  const paper = new TextEncoder().encode('synthetic document').buffer
  const expected = await documentHash(paper)
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
  try {
    expect(randomId()).toMatch(/^[a-f0-9]{32}$/)
    expect(await documentHash(paper)).toBe(expected)
  } finally { vi.unstubAllGlobals() }
})
