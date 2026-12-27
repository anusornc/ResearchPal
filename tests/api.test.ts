import { createServer } from 'node:http'
import { once } from 'node:events'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { handleApi, isLocalHost } from '../server/api.ts'

const body = { provider: 'openai', passage: 'Selected text', language: 'English', model: 'gpt-5-mini' }
const key = 'only-for-testing'
const remote = vi.fn(async () => Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'A clear explanation' }] }] }))
const server = createServer((req, res) => void handleApi(req, res, remote))
let origin: string
beforeAll(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('No port assigned')
  origin = 'http://127.0.0.1:' + addr.port
})
afterAll(() => server.close())
beforeEach(() => remote.mockClear())

function post(data: unknown, options: Record<string, string> = {}) {
  return fetch(origin + '/api/explain', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, origin, ...options },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  })
}

it('only serves requests addressed to a local host', () => {
  expect(isLocalHost('127.0.0.1:4173')).toBe(true)
  expect(isLocalHost('localhost')).toBe(true)
  expect(isLocalHost('localhost.attacker.example')).toBe(false)
  expect(isLocalHost(undefined)).toBe(false)
})
it('explains a valid passage without caching the request or returning credentials', async () => {
  const res = await post(body)
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toContain('no-store')
  expect(await res.json()).toEqual({ answer: 'A clear explanation' })
})
it.each([
  [{ origin: 'https://some-other-site.com' }, 403],
  [{ authorization: '' }, 401],
  [{ authorization: 'Bearer invalid key' }, 401],
  [{ 'content-type': 'text/plain' }, 415],
] as const)('rejects invalid origin, authorization or MIME type before making a provider call (%i)', async (headers, status) => {
  expect((await post(body, headers)).status).toBe(status)
  expect(remote).not.toHaveBeenCalled()
})
it('rejects unsupported API routes and methods', async () => {
  expect((await fetch(origin + '/api/explain')).status).toBe(405)
  expect((await fetch(origin + '/api/upload')).status).toBe(404)
})
it.each([
  ['invalid body', 'not-json'],
  ['empty passage', { ...body, passage: '  ' }],
  ['overlong passage', { ...body, passage: 'x'.repeat(6001) }],
  ['custom endpoint', { ...body, provider: 'https://other.example' }],
  ['unrequested file data', { ...body, file: 'paper.pdf' }],
  ['malformed model', { ...body, model: 'https://some.example' }],
  ['invalid question', { ...body, question: 'a'.repeat(801) }],
])('rejects %s before making a network request', async (_title, invalid) => {
  expect((await post(invalid)).status).toBe(400)
  expect(remote).not.toHaveBeenCalled()
})
it('rejects an oversized request', async () => {
  expect((await post('a'.repeat(65536))).status).toBe(413)
  expect(remote).not.toHaveBeenCalled()
})
it('redacts provider errors across the HTTP boundary', async () => {
  remote.mockResolvedValueOnce(new Response('debug trace ' + key, { status: 401 }))
  const res = await post(body)
  expect(res.status).toBe(401)
  expect(await res.text()).not.toContain(key)
})
