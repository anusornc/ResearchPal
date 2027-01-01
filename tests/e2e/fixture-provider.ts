/**
 * Preloaded only by Playwright and the native smoke test. Exercise the HTTP handler and provider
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
  const agnes = url === 'https://apihub.agnes-ai.com/v1/chat/completions'
  if (agnes && (headers.get('content-type') !== 'application/json' || body.model !== 'agnes-3.0-flash' ||
      body.messages.length !== 2 || body.messages[0].role !== 'system' || body.messages[1].role !== 'user')) {
    throw new Error('Unexpected Agnes AI chat request')
  }
  const instructions = agnes ? body.messages[0].content : body.instructions
  const input = agnes ? body.messages[1].content : body.input
  if ((agnes || (url === 'https://api.openai.com/v1/responses' && body.store === false)) &&
      instructions.includes('English') && instructions.includes('untrusted') && JSON.parse(input).sentences) {
    const { sentences } = JSON.parse(input)
    if (!sentences.every((row: { page: number }) => row.page === 1)) throw new Error('Unexpected sample page')
    const highlights = [
      { category: 'goal', match: 'How much of what we learn', explanation: 'The paper asks how long we retain what we learn.' },
      { category: 'method', match: 'In spaced practice', explanation: 'The review sessions are separated in time.' },
    ].map(({ category, match, explanation }) => ({
      id: sentences.find((row: { text: string }) => row.text.includes(match))?.id, category, explanation,
    }))
    const text = JSON.stringify({ highlights })
    if (agnes) return Response.json({ choices: [{ message: { role: 'assistant', content: text } }] })
    return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })
  }
  if (url === 'https://api.openai.com/v1/responses' && body.store === false &&
      body.instructions.includes('Thai') && body.instructions.includes('untrusted') && JSON.parse(body.input).sentences) {
    const { sentences } = JSON.parse(body.input)
    if (sentences.length !== 5 || sentences[0].text !== 'Why do memories last longer after a delay?' ||
        sentences[3].page !== 2 || sentences[3].id !== 4) throw new Error('Unexpected guide text')
    const highlights = [
      { id: 4, category: 'result', explanation: 'จำรายละเอียดได้มากขึ้น' },
      { id: 1, category: 'goal', explanation: 'เหตุผลที่งานวิจัยนี้สำคัญ' },
      { id: 3, category: 'method', explanation: 'เปรียบเทียบเวลาทบทวน' },
    ]
    return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ highlights }) }] }] })
  }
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
  if ((agnes || url === 'https://openrouter.ai/api/v1/chat/completions' || url === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions') &&
    body.messages[0].content.includes('Thai') && JSON.parse(body.messages[1].content).passage === expected) {
    return Response.json({ choices: [{ message: { content: answer } }] })
  }
  throw new Error('Unexpected provider or payload')
}
export {}
