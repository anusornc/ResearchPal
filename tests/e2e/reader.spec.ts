import { expect, test } from '@playwright/test'
import { configure, dragOver, localPaper } from './helpers.ts'

test('opens the example PDF with selectable text and navigates between saved highlights', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.textLayer').first()).toContainText('The Spacing Effect in Human Memory')
  await expect(page.locator('blockquote')).toContainText('Distributing study sessions')
  await page.getByRole('tab', { name: /Highlights/ }).click()
  await page.getByRole('button', { name: /A gap must be long enough/ }).click()
  await expect(page.getByRole('textbox', { name: 'Page number' })).toHaveValue('2')
  await expect(page.locator('blockquote')).toContainText('A gap must be long enough')
})

test('opens a private file, highlights locally, and restores it after reopening without an API key', async ({ page }) => {
  const paper = await localPaper()
  const sent: string[] = []
  page.on('request', req => { if (req.method() === 'POST') sent.push(req.url()) })
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(paper)
  await dragOver(page, 'A small sample')
  await expect(page.locator('blockquote')).toContainText('A small sample limits the conclusions.')
  await expect(page.getByRole('button', { name: 'Set up AI' })).toBeVisible()
  const mark = page.locator('[data-highlight]').first()
  const width = (await mark.boundingBox())!.width
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(async () => (await mark.boundingBox())?.width).toBeGreaterThan(width)
  await page.reload()
  await page.locator('input[type=file]').setInputFiles(paper)
  await expect(page.locator('[data-highlight]')).toHaveCount(1)
  expect(sent).toEqual([])
})

test('automatically explains one selection, protects the key and asks a follow-up', async ({ page }) => {
  const calls: { body: Record<string,string>, auth: string | undefined }[] = []
  await page.route('**/api/explain', async route => {
    const request = route.request()
    const body = request.postDataJSON()
    calls.push({ body, auth: request.headers().authorization })
    await route.fulfill({ json: { answer: body.question ? 'A new answer' : 'คำอธิบายแบบย่อ' } })
  })
  await page.goto('/')
  await configure(page, 'gemini')
  await page.locator('input[type=file]').setInputFiles(await localPaper())
  await dragOver(page, 'A small sample')
  await expect(page.getByText('คำอธิบายแบบย่อ')).toBeVisible()
  expect(calls).toEqual([{
    auth: 'Bearer test-api-key-do-not-store',
    body: { passage: 'A small sample limits the conclusions.', provider: 'gemini', model: 'gemini-3.1-flash-lite', language: 'Thai' },
  }])
  await page.getByLabel('Ask a follow-up').fill('What is the limitation?')
  await page.getByLabel('Ask a follow-up').press('Enter')
  await expect(page.getByText('A new answer')).toBeVisible()
  expect(calls).toHaveLength(2)
  expect(calls[1]?.body.question).toBe('What is the limitation?')
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  expect(storage).not.toContain('test-api-key-do-not-store')
  expect(storage).not.toContain('Other private material')
  await page.getByRole('button', { name: 'AI settings', exact: true }).click()
  await expect(page.locator('#key')).toHaveAttribute('type', 'password')
  await page.getByLabel('AI provider').selectOption('anthropic')
  await expect(page.locator('#key')).toHaveValue('')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'AI settings' }).click()
  await expect(page.locator('#key')).toHaveValue('')
  await expect(page.getByLabel('AI provider')).toHaveValue('gemini')
})

test('manual mode, failed explanation, retry, and export preserve the passage', async ({ page }) => {
  let calls = 0
  await page.route('**/api/explain', async route => {
    calls++
    await route.fulfill(calls === 1 ? { status: 429, json: { error: 'Usage limit reached.' } } : { json: { answer: 'A useful answer.' } })
  })
  await page.goto('/')
  await configure(page, 'openrouter', false)
  await page.locator('input[type=file]').setInputFiles(await localPaper())
  await dragOver(page, 'A small sample')
  const manual = page.getByRole('button', { name: 'Explain highlight' })
  await expect(manual).toBeVisible()
  expect(calls).toBe(0)
  await manual.click()
  await expect(page.getByText('Usage limit reached.')).toBeVisible()
  await expect(page.locator('blockquote')).toHaveText('A small sample limits the conclusions.')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('A useful answer.')).toBeVisible()
  await page.getByRole('tab', { name: /Highlights/ }).click()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export highlights' }).click()
  const file = await dl
  expect(file.suggestedFilename()).toContain('Highlights.md')
  const stream = await file.createReadStream()
  let md = ''
  for await (const chunk of stream) md += chunk.toString()
  expect(md).toContain('A small sample limits the conclusions.')
  expect(md).toContain('A useful answer.')
  expect(md).not.toContain('test-api-key-do-not-store')
})

for (const [id, model] of [
  ['openai', 'gpt-5.4-mini'], ['gemini', 'gemini-3.1-flash-lite'],
  ['anthropic', 'claude-haiku-5-5'], ['openrouter', 'openai/gpt-5-mini'],
  ['thaillm', 'pathumma-thaillm-qwen3-8b-think-3.0.0'],
  ['agnes', 'agnes-3.0-flash'],
] as const) {
  test('browser through local API to simulated ' + id + ' endpoint', async ({ page }) => {
    await page.goto('/')
    await configure(page, id)
    await page.locator('input[type=file]').setInputFiles(await localPaper())
    await dragOver(page, 'A small sample')
    const expected = id === 'thaillm' ? 'คำอธิบายจำลองจาก ' + model : 'This is a simulated response from ' + model + '.'
    await expect(page.locator('.answer')).toHaveText(expected)
  })
}

test('developer server renders an actual PDF and can explain an existing local mark on setup', async ({ page }) => {
  await page.goto('http://127.0.0.1:4188/')
  await expect(page.locator('blockquote')).toContainText('Distributing study sessions')
  await page.locator('input[type=file]').setInputFiles(await localPaper())
  await dragOver(page, 'A small sample')
  await page.getByRole('button', { name: 'Set up AI' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#key').fill('test-api-key-do-not-store')
  await dialog.getByLabel('Explanation language').selectOption('Thai')
  await dialog.getByRole('checkbox', { name: /I allow/ }).check()
  await dialog.getByRole('button', { name: 'Save & explain' }).click()
  await expect(page.getByText('This is a simulated response from gpt-5.4-mini.')).toBeVisible()
})

test('ThaiLLM keeps a highlight on a language mismatch and retries only on demand', async ({ page }) => {
  let posts = 0
  page.on('request', req => { if (req.method() === 'POST') posts++ })
  await page.goto('http://127.0.0.1:4188/')
  await configure(page, 'thaillm')
  await page.getByRole('button', { name: 'AI settings', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const model = dialog.getByLabel('Model ID')
  const original = await model.inputValue()
  await model.fill('fixture-english-only')
  await dialog.getByRole('button', { name: 'Save settings' }).click()
  const paper = await localPaper()
  await page.getByLabel('Choose PDF file').setInputFiles(paper)
  await dragOver(page, 'A small sample')
  const error = page.locator('.request-error')
  await expect(error).toContainText('ThaiLLM returned no Thai text')
  await expect(page.locator('blockquote')).toHaveText('A small sample limits the conclusions.')
  await expect(page.locator('.answer')).toHaveCount(0)
  await page.getByRole('tab', { name: /Highlights/ }).click()
  await expect(page.getByText('Explanation saved')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Explain' }).click()
  await error.getByRole('button', { name: 'AI settings' }).click()
  await model.fill(original)
  await dialog.getByRole('button', { name: 'Save settings' }).click()
  await expect(dialog).not.toBeVisible()
  expect(posts).toBe(1)
  await error.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.answer')).toHaveText('คำอธิบายจำลองจาก ' + original)
  await expect(page.locator('[data-highlight]')).toHaveCount(1)
  await page.getByRole('tab', { name: /Highlights/ }).click()
  await page.getByRole('button', { name: 'More export options' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Annotated PDF' }).click()
  expect(await (await download).failure()).toBeNull()
  await page.reload()
  await page.getByLabel('Choose PDF file').setInputFiles(paper)
  await expect(page.locator('.answer')).toHaveText('คำอธิบายจำลองจาก ' + original)
  expect(posts).toBe(2)
})

test('search jumps across pages, then closing search removes the result overlay', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Find in PDF' }).click()
  await page.getByLabel('Find text').fill('effect size')
  await expect(page.locator('.search-hit').first()).toBeInViewport()
  await expect(page.getByRole('textbox', { name: 'Page number' })).toHaveValue('4')
  await page.keyboard.press('Escape')
  await expect(page.locator('.search-hit')).toHaveCount(0)
  await page.getByRole('button', { name: 'Page thumbnails' }).click()
  await page.getByRole('button', { name: 'Go to page 1' }).click()
  await expect(page.getByRole('textbox', { name: 'Page number' })).toHaveValue('1')
})

test('no selection is sent in plain selection mode, and multi-line highlighting keeps the words in order', async ({ page }) => {
  const requests: string[] = []
  page.on('request', req => { if (req.method() === 'POST') requests.push(req.url()) })
  await page.goto('/')
  await page.getByRole('button', { name: 'Select text without highlighting' }).click()
  await dragOver(page, 'How much of what we learn')
  await expect(page.locator('blockquote')).toContainText('Distributing study sessions')
  await page.getByRole('button', { name: 'Blue highlighter' }).click()
  const line = (text: string) => page.locator('.textLayer span').filter({ hasText: text }).first().boundingBox()
  const start = (await line('A student who spends'))!
  const end = (await line('That feeling says'))!
  await page.mouse.move(start.x + 1, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(end.x + end.width - 1, end.y + end.height / 2, { steps: 14 })
  await page.mouse.up()
  await expect(page.locator('blockquote')).toContainText('end of the session. That feeling says')
  await expect(page.locator('[data-page="1"] [data-highlight][data-color=blue]')).toHaveCount(2)
  await page.getByRole('button', { name: 'Highlight options' }).click()
  await page.getByRole('button', { name: 'Delete highlight' }).click()
  await expect(page.locator('[data-page="1"] [data-color=blue]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('blockquote')).toContainText('That feeling says')
  expect(requests).toEqual([])
})
