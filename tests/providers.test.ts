import { describe, expect, it, vi } from 'vitest'
import { explain } from '../server/providers.ts'
import { providers } from '../src/shared/contracts.ts'

const key = 'example-secret-for-local-test'
const passage = 'Memory improves after spaced study.'
const params = { provider: 'openai', model: 'gpt-5.4-mini', passage, language: 'Thai' } as const

describe('provider boundary', () => {
  it('sends an authenticated, non-stored OpenAI request and returns only the answer', async () => {
    const remote = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
      output: [
        { type: 'reasoning', summary: [] },
        { type: 'message', content: [{ type: 'output_text', text: '  การทบทวน  ' }] },
      ],
    }))
    expect(await explain(params, key, remote)).toBe('การทบทวน')
    const [url, init] = remote.mock.calls[0]!
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + key)
    expect(init.redirect).toBe('error')
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: params.model, store: false, instructions: expect.stringContaining('Thai'),
      input: expect.stringContaining(passage),
    })
    expect(String(init.body)).not.toContain(key)
  })
})

it.each([
  ['anthropic', 'https://api.anthropic.com/v1/messages', { content: [{ type: 'thinking' }, { type: 'text', text: 'OK' }] }],
  ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', { choices: [{ message: { content: 'OK' } }] }],
  ['openrouter', 'https://openrouter.ai/api/v1/chat/completions', { choices: [{ message: { content: 'OK' } }] }],
] as const)('supports %s follow-ups at a fixed host and separates passage data from instructions', async (provider, url, body) => {
  const remote = vi.fn(async (_url: string, _options: RequestInit) => Response.json(body))
  const question = 'What is a concrete example?'
  expect(await explain({ ...params, provider, question, language: 'Same as passage' }, key, remote)).toBe('OK')
  const [called, options] = remote.mock.calls[0]!
  const headers = new Headers(options.headers)
  expect(called).toBe(url)
  if (provider === 'anthropic') {
    expect(headers.get('x-api-key')).toBe(key)
    expect(headers.get('anthropic-version')).toBe('2023-06-01')
  } else expect(headers.get('authorization')).toBe('Bearer ' + key)
  const data = JSON.parse(String(options.body))
  expect(data.system ?? data.messages[0].content).toContain('language of the passage')
  expect(JSON.parse(data.messages.at(-1).content)).toEqual({ passage, question })
})

it('uses the ThaiLLM chat contract and saves only the final Thai answer', async () => {
  const model = 'pathumma-thaillm-qwen3-8b-think-3.0.0'
  expect(providers.thaillm.model).toBe(model)
  const remote = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
    choices: [{ message: { reasoning_content: 'private analysis', content: '<think>draft</think>\nคำอธิบาย' } }],
  }))
  const question = 'หมายความว่าอย่างไร'
  const input = { ...params, provider: 'thaillm', question, model } as const
  expect(await explain(input, key, remote)).toBe('คำอธิบาย')
  const [url, init] = remote.mock.calls[0]!
  expect(url).toBe('https://thaillm.or.th/api/v1/chat/completions')
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + key)
  expect(init.redirect).toBe('error')
  expect(JSON.parse(String(init.body))).toEqual({
    model, max_tokens: 2048, temperature: 0.3,
    messages: [{ role: 'system', content: expect.stringContaining('ภาษาไทย') },
      { role: 'user', content: expect.any(String) }],
  })
  const content = JSON.parse(String(init.body)).messages[1].content
  expect(JSON.parse(content)).toEqual({ passage, question, task: expect.stringContaining('ภาษาไทย') })
  const incomplete = async () => Response.json({ choices: [{ message: { content: '<think>unfinished' } }] })
  await expect(explain(input, key, incomplete)).rejects.toMatchObject({ status: 502 })
})

it('reinforces Thai output for an English highlight without requiring a follow-up question', async () => {
  const remote = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
    choices: [{ message: { content: 'การเว้นระยะระหว่างการเรียนช่วยให้จดจำได้ดีขึ้น' } }],
  }))
  const input = { ...params, provider: 'thaillm', model: providers.thaillm.model } as const
  await explain(input, key, remote)
  const body = JSON.parse(String(remote.mock.calls[0]![1].body))
  expect(body.messages[0].content).toContain('ภาษาไทย')
  expect(JSON.parse(body.messages[1].content)).toEqual({ passage, task: expect.stringContaining('ภาษาไทย') })
  expect(remote).toHaveBeenCalledTimes(1)
})

it('offers a manual retry for a ThaiLLM language mismatch without a second provider charge', async () => {
  const remote = vi.fn(async () => Response.json({
    choices: [{ message: { content: '<think>ร่าง</think>An answer in English.' } }],
  }))
  const input = { ...params, provider: 'thaillm', model: providers.thaillm.model } as const
  await expect(explain(input, key, remote)).rejects.toMatchObject({
    status: 502, message: expect.stringContaining('Thai text'),
  })
  expect(remote).toHaveBeenCalledTimes(1)
})

it.each(['English', 'Same as passage'] as const)('keeps ThaiLLM selectable in %s mode', async language => {
  const remote = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
    choices: [{ message: { content: 'Explanations are available in English.' } }],
  }))
  const input = { ...params, provider: 'thaillm', model: providers.thaillm.model, language } as const
  expect(await explain(input, key, remote)).toContain('English')
  const body = JSON.parse(String(remote.mock.calls[0]![1].body))
  expect(JSON.parse(body.messages[1].content)).toEqual({ passage })
  expect(body.messages[0].content).not.toContain('ภาษาไทย')
})

it.each([400, 401, 403, 404, 429, 500])('reports %i without relaying upstream data', async status => {
  const remote = async () => new Response('bad: ' + key, { status })
  await expect(explain(params, key, remote)).rejects.toMatchObject({
    status: status === 500 ? 502 : status,
    message: expect.not.stringContaining(key),
  })
})

it.each([
  () => Promise.reject(new Error('private ' + key)),
  async () => new Response('<html>Oops</html>'),
  async () => Response.json({ output: [] }),
  async () => Response.json({ output: [{ type: 'message', content: [{ type: 'refusal' }] }] }),
])('turns missing or unreadable answers into a safe error', async remote => {
  await expect(explain(params, key, remote)).rejects.toMatchObject({ status: 502, message: expect.not.stringContaining(key) })
})

it('handles a provider timeout', async () => {
  const remote = async () => { throw new DOMException('Timeout', 'TimeoutError') }
  await expect(explain(params, key, remote)).rejects.toMatchObject({ status: 504 })
})

it('does not persist accidentally echoed credentials in a successful provider reply', async () => {
  const remote = async () => Response.json({ choices: [{ message: { content: 'unexpected echo: ' + key } }] })
  await expect(explain({ ...params, provider: 'thaillm' }, key, remote)).rejects.toMatchObject({
    status: 502, message: expect.not.stringContaining(key),
  })
})
