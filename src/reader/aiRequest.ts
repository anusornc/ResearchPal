import type { ExplainRequest, SkimRequest } from '../shared/contracts.ts'

export async function aiRequest(body: ExplainRequest | SkimRequest, key: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const guide = 'sentences' in body
  if (import.meta.env.MODE === 'tablet') {
    const { explainOnDevice, skimOnDevice } = await import('../tablet/native.ts')
    return (guide ? skimOnDevice : explainOnDevice)(body, key, signal)
  }
  return fetch(guide ? '/api/skim' : '/api/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
    signal,
    cache: 'no-store',
    redirect: 'error',
  })
}
