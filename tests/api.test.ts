import { createServer } from 'node:http'
import { once } from 'node:events'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { handleApi, isLocalHost } from '../server/api.ts'

const body = { provider: 'openai', passage: 'Selected text', language: 'English', model: 'gpt-5-mini' }
const key = 'only-for-testing'
const remote = vi.fn(async (_url: string, _init: RequestInit) =>
  Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'A clear explanation' }] }] }))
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

function post(data: unknown, options: Record<string, string> = {}, route = '/api/explain') {
  return fetch(origin + route, {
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

it('reports an Agnes AI billing error without exposing the provider response or retrying', async () => {
  remote.mockResolvedValueOnce(new Response('private billing details ' + key, { status: 402 }))
  const res = await post({ ...body, provider: 'agnes', model: 'agnes-3.0-flash' })
  expect(res.status).toBe(402)
  const { error } = await res.json()
  expect(error).toContain('balance')
  expect(error).not.toContain('private billing details')
  expect(error).not.toContain(key)
  expect(remote).toHaveBeenCalledTimes(1)
})

const skimBody = {
  provider: 'openai', language: 'English', model: 'gpt-5-mini',
  sentences: [{ page: 1, text: 'Why do we remember?' }, { page: 2, text: 'We compared two study schedules.' }],
}
const skimResponse = (text: string) => Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })

it('asks AI to select and explain numbered source sentences for skimming', async () => {
  const result = { highlights: [{ id: 2, category: 'method', explanation: 'The study compares two ways of scheduling practice.' }] }
  remote.mockResolvedValueOnce(skimResponse(JSON.stringify(result)))
  const res = await post(skimBody, {}, '/api/skim')
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toContain('no-store')
  expect(await res.json()).toEqual(result)
  const data = JSON.parse(String(remote.mock.calls[0]![1].body))
  expect(data.instructions).toContain('untrusted')
  expect(data.instructions).toContain('goal')
  expect(data.instructions).toContain('method')
  expect(data.instructions).toContain('result')
  expect(JSON.parse(data.input).sentences).toEqual(skimBody.sentences.map((s, index) => ({ id: index + 1, ...s })))
  expect(data.store).toBe(false)
  expect(data.input).not.toContain(key)
})

it.each([
  { highlights: [{ id: 3, category: 'result', explanation: 'Unlinked.' }] },
  { highlights: [{ id: 1, category: 'result', text: 'Made-up quote.', explanation: 'Extra field.' }] },
  { highlights: [{ id: 1, category: 'unrecognized', explanation: 'Bad label.' }] },
  { highlights: [{ id: 2, category: 'goal', explanation: 'A' }, { id: 2, category: 'method', explanation: 'B' }] },
  { highlights: [{ id: 1, category: 'goal', explanation: key }] },
])('rejects unsupported skimming output without exposing source or secrets (%#)', async result => {
  remote.mockResolvedValueOnce(skimResponse(JSON.stringify(result)))
  const res = await post(skimBody, {}, '/api/skim')
  expect(res.status).toBe(502)
  const error = await res.text()
  expect(error).not.toContain(key)
  expect(error).not.toContain(skimBody.sentences[0]!.text)
})

it('requires authorization and strictly bounded, text-only batches', async () => {
  expect((await post(skimBody, { authorization: '' }, '/api/skim')).status).toBe(401)
  expect((await post(skimBody, { origin: 'https://example.test' }, '/api/skim')).status).toBe(403)
  expect((await post(body, {}, '/api/skim')).status).toBe(400)
  expect((await post(skimBody, {}, '/api/explain')).status).toBe(400)
  for (const sentences of [[], [{ id: 1, page: 1, text: 'x' }], [{ page: 0, text: 'bad' }],
    [{ page: 1, text: 'a'.repeat(901) }], Array.from({ length: 101 }, () => ({ text: 'short', page: 1 })),
    Array.from({ length: 10 }, () => ({ text: 'a'.repeat(850), page: 1 }))]) {
    expect((await post({ ...skimBody, sentences }, {}, '/api/skim')).status).toBe(400)
  }
  expect((await post({ ...skimBody, filename: 'no.pdf' }, {}, '/api/skim')).status).toBe(400)
  expect(remote).not.toHaveBeenCalled()
})
