/**
 * Preloaded only by Playwright. Exercise the real HTTP handler and the provider
 * adapters, but replace the last hop so tests can never charge a real account.
 */
globalThis.fetch = async (url, init) => {
  const headers = new Headers(init?.headers)
  const sampleKey = 'test-api-key-do-not-store'
  const expected = 'A small sample limits the conclusions.'
  if (!init?.body || typeof init.body !== 'string' || init.method !== 'POST' || init.redirect !== 'error') {
    throw new Error('Unexpected network operation in test')
  }
  const body = JSON.parse(init.body)
  if (init.body.includes('Other private material') || init.body.includes(sampleKey)) {
    throw new Error('Unexpected PDF or credential data')
  }
  const answer = 'This is a simulated response from ' + body.model + '.'
  if (url === 'https://api.anthropic.com/v1/messages') {
    if (headers.get('x-api-key') !== sampleKey || !body.system.includes('Thai') ||
        JSON.parse(body.messages[0].content).passage !== expected) return new Response(null, { status: 401 })
    return Response.json({ content: [{ type: 'text', text: answer }] })
  }
  if (headers.get('authorization') !== 'Bearer ' + sampleKey) return new Response(null, { status: 401 })
  if (url === 'https://api.openai.com/v1/responses' && body.store === false &&
    body.instructions.includes('Thai') && JSON.parse(body.input).passage === expected) {
    return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: answer }] }] })
  }
  if (url === 'https://thaillm.or.th/api/v1/chat/completions' && body.max_tokens === 2048 && body.temperature === 0.3 &&
      body.messages[0].content.includes('ภาษาไทย') && JSON.parse(body.messages[1].content).passage === expected &&
      JSON.parse(body.messages[1].content).task?.includes('ภาษาไทย')) {
    const content = body.model === 'fixture-english-only'
      ? '<think>ร่าง</think>This reply is in the wrong language.'
      : '<think>draft</think>คำอธิบายจำลองจาก ' + body.model
    return Response.json({ choices: [{ message: { content } }] })
  }
  if ((url === 'https://openrouter.ai/api/v1/chat/completions' || url === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions') &&
    body.messages[0].content.includes('Thai') && JSON.parse(body.messages[1].content).passage === expected) {
    return Response.json({ choices: [{ message: { content: answer } }] })
  }
  throw new Error('Unexpected provider or payload')
}
export {}
