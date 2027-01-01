import type { IncomingMessage, ServerResponse } from 'node:http'
import { requestSchema, skimRequestSchema, validKey } from '../src/shared/contracts.ts'
import { explain, skim, ProviderError, type Transport } from './providers.ts'

export function isLocalHost(host?: string): boolean {
  return /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host ?? '')
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 48 * 1024) throw new ProviderError(413, 'Request too large. Select a shorter passage.')
    chunks.push(chunk)
  }
  try {
    const schema = req.url === '/api/skim' ? skimRequestSchema : requestSchema
    return schema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  } catch {
    throw new ProviderError(400, 'Invalid request. Check the model and selected text.')
  }
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, transport?: Transport) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  const reject = (status: number, error: string) => {
    res.writeHead(status).end(JSON.stringify({ error }))
  }
  if (req.url !== '/api/explain' && req.url !== '/api/skim') return reject(404, 'Unknown route.')
  if (req.method !== 'POST') return reject(405, 'POST required.')
  const { host, origin, authorization } = req.headers
  if (!isLocalHost(host) || origin !== 'http://' + host) return reject(403, 'Use the local ResearchPal app.')
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reject(415, 'JSON required.')
  const key = validKey.safeParse(authorization?.match(/^Bearer (.+)$/)?.[1])
  if (!key.success) return reject(401, 'Enter a valid key in AI settings.')

  const controller = new AbortController()
  res.on('close', () => controller.abort())
  try {
    const input = await readBody(req)
    const result = 'sentences' in input ? await skim(input, key.data, transport, controller.signal)
      : { answer: await explain(input, key.data, transport, controller.signal) }
    res.writeHead(200).end(JSON.stringify(result))
  } catch (error) {
    if (error instanceof ProviderError) return reject(error.status, error.message)
    reject(500, 'Unable to explain this passage.')
  }
}
