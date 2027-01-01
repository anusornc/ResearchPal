import { expect, test, type Page } from '@playwright/test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { configure } from './helpers.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'AI Guide' })
const panel = (page: Page) => page.getByRole('complementary', { name: 'AI Guide' })
const sentences = [
  'Why do memories last longer after a delay?',
  'Two groups read the same story twice.',
  'The second group returned after a day.',
  'They recalled more details a week later.',
  'The difference was modest in this sample.',
]
async function openPaper(page: Page) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  const first = doc.addPage([612, 792])
  first.drawText(sentences[0]!, { x: 56, y: 630, size: 14, font })
  first.drawText(sentences[1] + ' ' + sentences[2], { x: 56, y: 590, size: 12, font })
  const second = doc.addPage([612, 792])
  second.drawText(sentences[3] + ' ' + sentences[4], { x: 56, y: 610, size: 12, font })
  await page.goto('/')
  await page.getByLabel('Choose PDF file').setInputFiles({
    name: 'Synthetic study.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()),
  })
  await expect(page.getByTitle('Synthetic study.pdf')).toBeVisible()
}

test('requires AI setup first, then skims a whole paper and links AI explanations to the selected sentences', async ({ page }) => {
  const requests: string[] = []
  page.on('request', req => { if (req.method() === 'POST') requests.push(req.postData()!) })
  await openPaper(page)
  await button(page, 'AI Guide').click()
  const settings = page.getByRole('dialog', { name: 'AI settings' })
  await expect(settings).toBeVisible({ timeout: 2200 })
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, 'Highlight only')).toHaveCount(0)
  await settings.getByLabel('AI provider').selectOption('openai')
  await settings.locator('#key').fill('test-api-key-do-not-store')
  await settings.getByLabel('Explanation language').selectOption('Thai')
  await settings.getByRole('checkbox', { name: /I allow/ }).check()
  await settings.getByRole('button', { name: /Save/ }).click()
  await expect(dialog(page)).toContainText('OpenAI')
  await expect(dialog(page)).toContainText('Thai')
  await expect(dialog(page)).toContainText('1 request')
  await expect(dialog(page).getByLabel('Pages to skim')).toHaveValue('all')
  expect(requests).toEqual([])
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('เหตุผลที่งานวิจัยนี้สำคัญ')
  expect(requests).toHaveLength(1)
  expect(JSON.parse(requests[0]!)).toEqual({
    provider: 'openai', model: 'gpt-5.4-mini', language: 'Thai',
    sentences: sentences.map((text, i) => ({ text, page: i < 3 ? 1 : 2 })),
  })
  await expect(page.locator('[data-skim][data-category="goal"]').first()).toBeInViewport()
  await expect(page.locator('[data-skim][data-category="method"]')).toHaveCount(1)
  await expect(page.locator('[data-skim][data-category="result"]')).toHaveCount(1)
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
  await button(page, 'Next highlight').click()
  await expect(panel(page)).toContainText('เปรียบเทียบเวลาทบทวน')
  await button(page, 'Next highlight').click()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(page.locator('[data-page="2"] [data-skim].current')).toBeInViewport()
  await expect(panel(page)).toContainText('จำรายละเอียดได้มากขึ้น')
  await button(page, 'Save highlight').click()
  await expect(page.locator('[data-page="2"] [data-highlight]')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.answer')).toContainText('จำรายละเอียดได้มากขึ้น')
  await button(page, 'AI Guide').click()
  await expect(settings).toBeVisible()
  await expect(settings.locator('#key')).toHaveValue('')
  expect(requests).toHaveLength(1)
})

test('Agnes AI requires its own key and permission, then skims the chosen page with Agnes 3.0 Flash', async ({ page }, info) => {
  await page.goto('/')
  await button(page, 'AI Guide').click()
  const setup = page.getByRole('dialog', { name: 'AI settings' })
  const provider = setup.getByLabel('AI provider')
  const key = setup.getByLabel('API key', { exact: true })
  const permission = setup.getByRole('checkbox', { name: /I allow/ })
  await key.fill('synthetic-key-for-another-provider')
  await permission.check()
  await expect(provider.getByRole('option', { name: 'Agnes AI' })).toHaveCount(1)
  await provider.selectOption({ label: 'Agnes AI' })
  await expect(key).toHaveValue('')
  await expect(permission).not.toBeChecked()
  await expect(permission).toHaveAccessibleName(/to Agnes AI\./)
  await expect(setup.getByLabel('Model ID')).toHaveValue('agnes-3.0-flash')
  await expect(setup.getByRole('link', { name: 'Get API key' })).toHaveAttribute('href', 'https://platform.agnes-ai.com/')
  await page.screenshot({ path: info.outputPath('agnes-ai.png') })
  await key.fill('test-api-key-do-not-store')
  await expect(button(page, 'Save & continue')).toBeDisabled()
  await permission.check()
  await button(page, 'Save & continue').click()
  await expect(dialog(page)).toContainText('Agnes AI · agnes-3.0-flash')
  await dialog(page).getByLabel('Pages to skim').selectOption('current')
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('how long we retain')
  await expect(page.locator('[data-page="1"] .skim-mark.current').first()).toBeInViewport()
  await page.reload()
  await button(page, 'AI settings').click()
  await expect(provider).toHaveValue('agnes')
  await expect(key).toHaveValue('')
  await expect(permission).not.toBeChecked()
})

test('the AI Guide button is neutral until opened and resets after setup or page selection is canceled', async ({ page }) => {
  const sent: string[] = []
  page.on('request', req => { if (req.method() === 'POST') sent.push(req.url()) })
  await openPaper(page)
  const trigger = page.locator('header button[aria-label="AI Guide"]')
  const neutral = await button(page, 'Reading guide').evaluate(el => getComputedStyle(el).backgroundColor)
  await expect(trigger).toHaveCSS('background-color', neutral)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  await page.mouse.move(0, 0)
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(trigger).not.toHaveCSS('background-color', neutral)
  await button(page, 'Close settings').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(trigger).toHaveCSS('background-color', neutral)
  await configure(page)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  await expect(button(page, 'Start skimming')).toBeEnabled()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await button(page, 'Cancel').click()
  await expect(panel(page)).toHaveCount(0)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(trigger).toHaveCSS('background-color', neutral)
  expect(sent).toEqual([])
})

test('filters, adjusts and navigates temporary overlays on real PDF text without more requests', async ({ page }, info) => {
  let calls = 0
  await page.route('**/api/skim', route => {
    calls++
    return route.fulfill({ json: { highlights: sentences.map((_, i) => ({
      id: i + 1, category: ['goal', 'method', 'method', 'result', 'result'][i], explanation: 'Explaining sentence ' + (i + 1),
    })) } })
  })
  await openPaper(page)
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await button(page, 'Start skimming').click()
  const guide = panel(page)
  await expect(guide.locator('.skim-card')).toHaveCount(4)
  await guide.getByLabel('Highlight density').selectOption('2')
  await expect(guide.locator('.skim-card')).toHaveCount(2)
  await guide.getByLabel('Highlight density').selectOption('6')
  await expect(guide.locator('.skim-card')).toHaveCount(5)
  await button(page, 'Method').click()
  await expect(page.locator('[data-skim][data-category="method"]')).toHaveCount(0)
  await expect(guide.locator('.skim-card')).toHaveCount(3)
  await button(page, 'Method').click()
  await guide.getByLabel('Highlight opacity').press('Home')
  await expect(page.locator('[data-skim]').first()).toHaveCSS('opacity', '0.1')
  await guide.getByLabel('Highlight opacity').press('End')
  await button(page, 'Hide skimming highlights').click()
  await expect(page.locator('[data-skim]')).toHaveCount(0)
  await button(page, 'Show skimming highlights').click()
  const target = page.locator('[data-skim][data-category="method"]').last()
  await expect(target).toBeInViewport()
  const line = page.locator('.textLayer span').filter({ hasText: sentences[2]! }).first()
  const markBox = await target.boundingBox(), lineBox = await line.boundingBox()
  expect(markBox!.x).toBeGreaterThan(lineBox!.x + lineBox!.width * .35)
  expect(Math.abs(markBox!.x + markBox!.width - lineBox!.x - lineBox!.width)).toBeLessThan(4)
  await page.mouse.click(markBox!.x + 6, markBox!.y + markBox!.height / 2)
  await expect(guide.locator('.skim-detail')).toContainText('Explaining sentence 3')
  await button(page, 'Zoom in').click()
  await expect(page.locator('[data-skim].current')).toBeInViewport()
  await expect.poll(async () => (await target.boundingBox())!.width).toBeGreaterThan(markBox!.width)
  await page.screenshot({ path: info.outputPath('skim-zoom.png') })
  await button(page, 'Close AI Guide').click()
  await expect(page.locator('[data-skim]')).toHaveCount(0)
  await expect(button(page, 'AI Guide')).toHaveAttribute('aria-expanded', 'false')
  await button(page, 'AI Guide').click()
  await expect(button(page, 'AI Guide')).toHaveAttribute('aria-expanded', 'true')
  await expect(guide.locator('.skim-detail')).toContainText('Explaining sentence 3')
  expect(calls).toBe(1)
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
})

type Sentence = { page: number, text: string }

test('sends only the chosen page range, rejects invalid bounds and can start over on the current page', async ({ page }) => {
  const sent: Sentence[][] = []
  await page.route('**/api/skim', route => {
    sent.push(route.request().postDataJSON().sentences)
    return route.fulfill({ json: { highlights: [{ id: 1, category: 'result', explanation: 'They remembered more.' }] } })
  })
  await openPaper(page)
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  const review = dialog(page)
  await review.getByLabel('Pages to skim').selectOption('range')
  await review.getByLabel('First page').fill('2')
  await review.getByLabel('Last page').fill('1')
  await expect(button(page, 'Start skimming')).toBeDisabled()
  await review.getByLabel('Last page').fill('3')
  await expect(review).toContainText('Choose a range between pages 1 and 2.')
  await expect(button(page, 'Start skimming')).toBeDisabled()
  await review.getByLabel('Last page').fill('2')
  await expect(review).toContainText('1 request')
  expect(sent).toEqual([])
  await button(page, 'Start skimming').click()
  await expect(page.locator('[data-page="2"] [data-skim].current')).toBeInViewport()
  expect(sent).toEqual([sentences.slice(3).map(text => ({ text, page: 2 }))])
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await button(page, 'Choose pages').click()
  await review.getByLabel('Pages to skim').selectOption('current')
  await button(page, 'Start skimming').click()
  await expect(panel(page).locator('.skim-card')).toHaveCount(1)
  expect(sent).toEqual([sent[0], sent[0]])
})

test('stopping, resuming and retrying a long paper preserve completed parts and ignore late responses', async ({ page }) => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  for (let i = 0; i < 3; i++) {
    const sheet = doc.addPage([612, 792])
    for (let row = 0; row < 40; row++) {
      sheet.drawText('In trial ' + (i * 40 + row + 1) + ' we tested the same recall task.', { x: 58, y: 720 - row * 16, size: 11, font })
    }
  }
  const sent: Sentence[][] = []
  let release: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/skim', async route => {
    const call = sent.push(route.request().postDataJSON().sentences)
    if (call === 2) await delayed
    if (call === 3) return route.fulfill({ status: 429, json: { error: 'Please try again later.' } })
    const explanation = call === 1 ? 'Initial part.' : call === 2 ? 'Canceled request.' : 'Final part.'
    await route.fulfill({ json: { highlights: [{ id: 1, category: 'method', explanation }] } })
  })
  await page.goto('/')
  await page.getByLabel('Choose PDF file').setInputFiles({
    name: 'Long study.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()),
  })
  await expect(page.getByTitle('Long study.pdf')).toBeVisible()
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await expect(dialog(page)).toContainText('2 requests')
  await button(page, 'Start skimming').click()
  const guide = panel(page)
  await expect(guide).toContainText('Initial part.')
  await expect(guide).toContainText('Skimming part 2 of 2')
  await expect.poll(() => sent.length).toBe(2)
  await button(page, 'Stop skimming').click()
  release!()
  await expect(guide).toContainText('1 of 2 parts completed.')
  await button(page, 'Resume skimming').click()
  await expect(guide).toContainText('Please try again later.')
  await expect(guide.locator('.skim-card')).toHaveCount(1)
  expect(sent).toHaveLength(3)
  await button(page, 'Try again').click()
  await expect(guide.locator('.skim-card')).toHaveCount(2)
  await button(page, 'Next highlight').click()
  await expect(guide).toContainText('Final part.')
  await expect(page.locator('[data-page="3"] [data-skim].current')).toBeInViewport()
  expect(sent).toHaveLength(4)
  expect(sent[1]).toEqual(sent[2])
  expect(sent[1]).toEqual(sent[3])
  expect(sent[0]!.length + sent[1]!.length).toEqual(120)
})

test('scans use local OCR first and send only the recognized page on explicit start', async ({ page }) => {
  test.setTimeout(60000)
  const sent: Sentence[][] = []
  await page.route('**/api/skim', route => {
    const rows: Sentence[] = route.request().postDataJSON().sentences
    sent.push(rows)
    const id = rows.findIndex(row => row.text.includes('Both groups took the same test')) + 1
    return route.fulfill({ json: { highlights: [{ id, category: 'method', explanation: 'ทั้งสองกลุ่มทำแบบทดสอบเดียวกัน' }] } })
  })
  await page.goto('/?sample=scan')
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await expect(dialog(page)).toContainText('2 pages have no readable text')
  await expect(button(page, 'Start skimming')).toBeDisabled()
  await button(page, 'Run OCR').click()
  await button(page, 'Start OCR').click()
  await expect(page.locator('[data-page="1"] .textLayer')).toContainText('บทคัดย่อ', { timeout: 25000 })
  await button(page, 'AI Guide').click()
  await expect(dialog(page)).toContainText('Page 2 has no readable text')
  await dialog(page).getByLabel('Pages to skim').selectOption('current')
  await expect(button(page, 'Run OCR')).toHaveCount(0)
  expect(sent).toEqual([])
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('Page 1 · OCR')
  await expect(panel(page)).toContainText('ทั้งสองกลุ่มทำแบบทดสอบเดียวกัน')
  await expect(page.locator('.skim-mark.current').first()).toBeInViewport()
  await button(page, 'Save highlight').click()
  await expect(page.locator('[data-highlight]').first()).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0]!.every(row => row.page === 1)).toBe(true)
  expect(sent[0]!.some(row => row.text.includes('บทคัดย่อ'))).toBe(true)
})

test('skims the sample with source-linked cards on desktop and narrow screens', async ({ page }, info) => {
  let requests = 0
  await page.route('**/api/skim', route => {
    requests++
    const rows: Sentence[] = route.request().postDataJSON().sentences
    const highlights = [
      { category: 'goal', phrase: 'How much of what we learn', explanation: 'The question is how much we remember after a delay. A study schedule can feel effective today and still leave us struggling to recall the material next week.' },
      { category: 'method', phrase: 'A second student could divide', explanation: 'The example holds total study time constant while changing the spacing of the sessions.' },
      { category: 'result', phrase: 'Research on the spacing effect', explanation: 'When we review can influence how much we recall later.' },
      { category: 'result', phrase: 'A quantitative review by Cepeda', explanation: 'The best gap between sessions depends on when you need to remember the material.' },
    ].map(({ category, explanation, phrase }) => ({
      id: rows.findIndex(row => row.text.includes(phrase)) + 1, category, explanation,
    })).filter(item => item.id > 0)
    return route.fulfill({ json: { highlights } })
  })
  await page.goto('/')
  await button(page, 'AI Guide').click()
  const settings = page.getByRole('dialog', { name: 'AI settings' })
  await settings.locator('#key').fill('test-api-key-do-not-store')
  await settings.getByRole('checkbox', { name: /I allow/ }).check()
  await button(page, 'Save & continue').click()
  await expect(button(page, 'Start skimming')).toBeEnabled()
  const fits = (el: HTMLElement | SVGElement) => el.scrollWidth <= el.clientWidth + 1
  await page.setViewportSize({ width: 320, height: 640 })
  await dialog(page).getByLabel('Pages to skim').selectOption('range')
  expect(await dialog(page).evaluate(fits)).toBe(true)
  await dialog(page).getByLabel('Pages to skim').selectOption('all')
  await page.setViewportSize({ width: 1440, height: 960 })
  await button(page, 'Start skimming').click()
  const guide = panel(page)
  await expect(guide.locator('.skim-card')).toHaveCount(4)
  await expect(guide).toContainText('The question is how much we remember')
  await expect(page.locator('[data-page="1"] [data-skim].current').first()).toBeInViewport()
  await expect(page.locator('[data-page="1"] [data-category="method"]').first()).toBeInViewport()
  const before = requests
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('ai-guide.png') })
  for (const [width, height] of [[1024, 740], [390, 844], [320, 640]] as const) {
    await page.setViewportSize({ width, height })
    if (!await guide.isVisible()) await button(page, 'AI Guide').click()
    await expect(guide).toBeVisible()
    await expect(button(page, 'View in PDF')).toBeInViewport()
    expect(await guide.evaluate(fits)).toBe(true)
    expect(await page.locator('.topbar').evaluate(fits)).toBe(true)
    await page.screenshot({ path: info.outputPath('guide-' + width + '.png') })
    if (width < 860) {
      await button(page, 'View in PDF').click()
      await expect(guide).toHaveCount(0)
      await expect(button(page, 'AI Guide')).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator('.skim-mark.current').first()).toBeInViewport()
      await button(page, 'AI Guide').click()
      await expect(button(page, 'AI Guide')).toHaveAttribute('aria-expanded', 'true')
      await expect(guide).toContainText('The question is how much we remember')
    }
  }
  expect(requests).toBe(before)
})

test('forgetting the key cancels a pending guide, clears its state and requires fresh setup', async ({ page }) => {
  let release: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  let requests = 0
  await page.route('**/api/skim', async route => {
    requests++
    await delayed
    await route.fulfill({ json: { highlights: [{ id: 2, category: 'goal', explanation: 'Late response.' }] } })
  })
  await openPaper(page)
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await button(page, 'Start skimming').click()
  await expect.poll(() => requests).toBe(1)
  await button(page, 'AI settings').click()
  await button(page, 'Forget key').click()
  await expect(panel(page)).toHaveCount(0)
  release!()
  await button(page, 'AI Guide').click()
  await expect(page.getByRole('dialog', { name: 'AI settings' }).locator('#key')).toHaveValue('')
  await button(page, 'Cancel').click()
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await expect(dialog(page)).toBeVisible()
  await expect(page.locator('[data-skim], [data-highlight]')).toHaveCount(0)
  expect(requests).toBe(1)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('test-api-key-do-not-store')
})

test('filters move to the remaining source, explain an empty filter and restore navigation', async ({ page }) => {
  await openPaper(page)
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('เหตุผลที่งานวิจัยนี้สำคัญ')
  await button(page, 'Goal').click()
  await button(page, 'Method').click()
  await expect(panel(page)).toContainText('จำรายละเอียดได้มากขึ้น')
  await expect(page.getByLabel('Page number')).toHaveValue('2', { timeout: 1800 })
  await expect(page.locator('[data-page="2"] [data-skim].current')).toBeInViewport()
  await button(page, 'Result').click()
  await expect(panel(page)).toContainText('Turn on a category')
  await expect(page.locator('[data-skim]')).toHaveCount(0)
  await button(page, 'Goal').click()
  await expect(page.getByLabel('Page number')).toHaveValue('1')
  await expect(page.locator('[data-skim].current')).toBeInViewport()
})

test('J and K step through guide sources without moving the reader under dialogs or inputs', async ({ page }) => {
  await openPaper(page)
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await button(page, 'Start skimming').click()
  const guide = panel(page)
  await expect(guide).toContainText('1 of 3')
  await page.keyboard.press('j')
  await expect(guide).toContainText('2 of 3', { timeout: 1800 })
  await page.keyboard.press('j')
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(guide.locator('.skim-detail')).toContainText('จำรายละเอียดได้มากขึ้น')
  await button(page, 'Choose pages').click()
  await page.keyboard.press('k')
  await button(page, 'Cancel').click()
  await expect(guide).toContainText('3 of 3')
  await guide.getByLabel('Highlight density').press('k')
  await expect(guide).toContainText('3 of 3')
  await button(page, 'Hide skimming highlights').click()
  await page.keyboard.press('k')
  await expect(page.getByLabel('Page number')).toHaveValue('1')
  await expect(guide).toContainText('2 of 3')
  await expect(page.locator('[data-skim]')).toHaveCount(0)
})

test('handles a page with no key points and preserves the existing note when a new guide overlaps it', async ({ page }) => {
  let calls = 0
  await page.route('**/api/skim', route => {
    const rows: Sentence[] = route.request().postDataJSON().sentences
    const id = rows.findIndex(row => row.text.startsWith('Distributing study sessions')) + 1
    const highlights = calls++ && id ? [{ id, category: 'result', explanation: 'A new interpretation.' }] : []
    return route.fulfill({ json: { highlights } })
  })
  await page.goto('/')
  await configure(page)
  await button(page, 'AI Guide').click()
  await dialog(page).getByLabel('Pages to skim').selectOption('current')
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('The model found no key passages')
  await button(page, 'Choose pages').click()
  await dialog(page).getByLabel('Pages to skim').selectOption('current')
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('A new interpretation.')
  await button(page, 'Save highlight').click()
  await expect(page.getByText('Already saved. Your original explanation was kept.')).toBeVisible()
  await button(page, 'Close AI Guide').click()
  await expect(page.locator('.answer')).toContainText('You remember more in the long run')
  await expect(page.locator('.answer')).not.toContainText('A new interpretation.')
  expect(calls).toBe(2)
})

test('reveals a right-column source at high zoom and leaves a clicked mark in place', async ({ page }) => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  const sheet = doc.addPage([612, 792])
  sheet.drawText('What changed?', { x: 55, y: 675, size: 11, font })
  sheet.drawText('Scores improved.', { x: 474, y: 445, size: 11, font })
  await page.route('**/api/skim', route => route.fulfill({ json: { highlights: [
    { id: 1, category: 'goal', explanation: 'The objective.' },
    { id: 2, category: 'result', explanation: 'The finding.' },
  ] } }))
  await page.setViewportSize({ width: 1100, height: 740 })
  await page.goto('/')
  await page.getByLabel('Choose PDF file').setInputFiles({
    name: 'Wide study.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()),
  })
  await expect(page.getByTitle('Wide study.pdf')).toBeVisible()
  await configure(page, 'openai', false)
  await button(page, 'AI Guide').click()
  await button(page, 'Start skimming').click()
  await expect(panel(page)).toContainText('The objective.')
  for (let i = 0; i < 6; i++) await button(page, 'Zoom in').click()
  const mark = page.locator('[data-skim][data-category="result"]')
  await expect(mark).toBeVisible()
  const view = page.locator('.reader-scroll')
  await view.evaluate(element => { element.scrollLeft = 0 })
  await button(page, 'Next highlight').click()
  await expect(mark).toBeInViewport({ ratio: .98, timeout: 2300 })
  await view.evaluate(element => element.scrollBy(0, 48))
  const box = (await mark.boundingBox())!
  await page.mouse.click(box.x + 4, box.y + box.height / 2)
  await expect(panel(page)).toContainText('The finding.')
  expect(Math.abs((await mark.boundingBox())!.y - box.y)).toBeLessThan(1)
})
