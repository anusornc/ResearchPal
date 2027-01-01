import { expect, test, type Page } from '@playwright/test'
import { configure, dragOver, localPaper } from './helpers.ts'

// Replace only the browser's speech device. Keep real PDF extraction and UI events.
async function device(page: Page) {
  await page.addInitScript(() => {
    const voices = [
      { name: 'Online', lang: 'en-US', default: true, localService: false, voiceURI: 'paid' },
      { name: 'Samantha', lang: 'en-US', default: false, localService: true, voiceURI: 'en' },
      { name: 'Kanya', lang: 'th-TH', default: false, localService: true, voiceURI: 'th' },
    ]
    const log: string[] = []
    let last: SpeechSynthesisUtterance
    class Device extends EventTarget {
      getVoices() { return voices }
      speak(item: SpeechSynthesisUtterance) {
        if (!item.voice?.localService) throw new Error('Only offline voices allowed')
        last = item
        log.push([item.voice.name, item.lang, item.rate, item.text].join(' | '))
        item.onstart?.call(item, {} as SpeechSynthesisEvent)
      }
      pause() { log.push('pause') }
      resume() { log.push('resume') }
      cancel() { log.push('cancel') }
    }
    Object.defineProperty(window, 'speechSynthesis', { value: new Device() })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {
      text: string
      constructor(text: string) { this.text = text }
      rate = 1
    } })
    Object.assign(window, {
      spoken: log,
      finish: () => last.onend?.call(last, {} as SpeechSynthesisEvent),
      fail: () => last.onerror?.call(last, { error: 'voice-unavailable' } as SpeechSynthesisErrorEvent),
    })
  })
}
const spoken = (page: Page) => page.evaluate(() => (window as Window & { spoken?: string[] }).spoken)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function openPaper(page: Page) {
  const sample = await localPaper()
  await page.goto('/')
  await page.getByLabel('Choose PDF file').setInputFiles(sample)
  await expect(page.getByTitle(sample.name)).toBeVisible()
}

test('reads from the current page with only local voices and no API calls', async ({ page }) => {
  await device(page)
  const requests: string[] = []
  page.on('request', r => { if (r.method() === 'POST' || !r.url().startsWith('http://127.0.0.1:')) requests.push(r.url()) })
  await openPaper(page)
  await button(page, 'Next page').click()
  await expect(button(page, 'Read aloud')).toBeVisible()
  await button(page, 'Read aloud').click()
  await expect(page.getByLabel('Reading voice')).not.toContainText('Online')
  expect(await spoken(page)).toEqual([])
  await button(page, 'Play').click()
  await expect.poll(() => spoken(page)).toEqual(['Samantha | en-US | 1 | Next page with a new topic.'])
  await button(page, 'Pause').click()
  await button(page, 'Resume reading').click()
  await button(page, 'Stop reading').click()
  expect((await spoken(page))?.slice(-3)).toEqual(['pause', 'resume', 'cancel'])
  expect(requests).toEqual([])
})

const finish = (page: Page) => page.evaluate(() => (window as Window & { finish?: () => void }).finish!())

test('follows the spoken line, skips backward and forward, and continues through the last page', async ({ page }) => {
  await device(page)
  await openPaper(page)
  await button(page, 'Read aloud').click()
  await page.getByLabel('Reading speed').selectOption('1.25')
  await button(page, 'Play').click()
  const last = async () => (await spoken(page))?.at(-1)
  await expect.poll(last).toBe('Samantha | en-US | 1.25 | Evidence from the first trial')
  await expect(page.locator('.speech-focus').first()).toBeInViewport()
  await finish(page)
  await expect.poll(last).toContain('A small sample limits the conclusions.')
  await button(page, 'Previous passage').click()
  await expect.poll(last).toContain('Evidence from the first trial')
  await button(page, 'Next passage').click()
  await expect.poll(last).toContain('A small sample')
  await finish(page)
  await expect.poll(last).toContain('Other private material')
  await finish(page)
  await expect.poll(last).toContain('Next page with a new topic.')
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(page.locator('[data-page="2"] .speech-focus').first()).toBeInViewport()
  await finish(page)
  await expect(page.getByText('Finished reading.', { exact: true })).toBeVisible()
  await expect(page.locator('.speech-focus')).toHaveCount(0)
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await button(page, 'Read aloud').click()
  await expect(page.getByLabel('Reading speed')).toHaveValue('1.25')
  expect(await spoken(page)).toEqual([])
})

test('offers OCR first, then reads just the current scanned page with English and Thai voices', async ({ page }) => {
  test.setTimeout(60_000)
  await device(page)
  await page.goto('/?sample=scan')
  await button(page, 'Read aloud').click()
  await button(page, 'Play').click()
  await expect(page.getByRole('region', { name: 'Read aloud controls' })).toContainText('Use OCR')
  expect(await spoken(page)).toEqual([])
  await button(page, 'Recognize text').click()
  await button(page, 'Start OCR').click()
  await expect(page.locator('[data-page="1"] .textLayer')).toContainText('บทคัดย่อ', { timeout: 20000 })
  await page.getByLabel('Read from').selectOption('page')
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.length).toBe(1)
  for (let i = 0; i < 45; i++) {
    const count = (await spoken(page))!.length
    await finish(page)
    await expect.poll(async () => (await spoken(page))!.length > count || await button(page, 'Play').isVisible()).toBe(true)
    if (await button(page, 'Play').isVisible()) break
  }
  const words = (await spoken(page))!
  expect(words.some(item => item.startsWith('Samantha | en-US') && item.includes('Both groups took'))).toBe(true)
  expect(words.some(item => item.startsWith('Kanya | th-TH') && item.includes('นักเรียนสิบสองคน'))).toBe(true)
  await expect(page.getByText('Finished reading.', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('1')
})

test('replays just a highlight or a saved explanation and stops on changing papers', async ({ page }) => {
  await device(page)
  const posts: string[] = []
  page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()) })
  await page.goto('/')
  const explanation = await page.locator('.answer').innerText()
  await button(page, 'Read aloud').click()
  const scope = page.getByLabel('Read from')
  await expect(scope).toContainText('Explanation')
  await scope.selectOption('answer')
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.length).toBe(1)
  expect(explanation).toContain((await spoken(page))![0]!.split(' | ')[3])
  await button(page, 'Close read aloud').click()
  await expect.poll(async () => (await spoken(page))?.at(-1)).toBe('cancel')
  await openPaper(page)
  await dragOver(page, 'A small sample')
  await button(page, 'Read aloud').click()
  await scope.selectOption('highlight')
  await expect(scope).not.toContainText('Explanation')
  await button(page, 'Play').click()
  await expect.poll(() => spoken(page)).toEqual(['Samantha | en-US | 1 | A small sample limits the conclusions.'])
  await finish(page)
  await expect(button(page, 'Play')).toBeVisible()
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.length).toBe(2)
  await page.getByRole('button', { name: /Document menu/ }).click()
  await button(page, 'Open sample paper').click()
  await expect.poll(async () => (await spoken(page))?.at(-1)).toBe('cancel')
  await expect(button(page, 'Play')).toHaveCount(0)
  await finish(page)
  expect((await spoken(page))?.length).toBe(3)
  expect(posts).toEqual([])
})

test('read aloud and its controls fit on desktop and phones, including focus mode', async ({ page }, info) => {
  await device(page)
  await page.goto('/')
  await button(page, 'Read aloud').click()
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.length).toBe(1)
  await page.evaluate(() => document.fonts.ready)
  for (let i = 0; i < 8; i++) {
    if ((await spoken(page))?.at(-1)?.includes('How much of what')) break
    await button(page, 'Next passage').click()
  }
  await page.mouse.move(0, 0)
  await expect(page.locator('.speech-focus').first()).toBeInViewport()
  const issues: string[] = []
  for (const width of [1440, 1366, 1280, 1171, 1100, 1081, 1041, 910, 861, 860, 781, 720, 601, 500, 481, 420, 390, 375, 360, 320]) {
    await page.setViewportSize({ width, height: width > 860 ? 920 : 700 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    const broken = await page.evaluate(() => {
      const bars = document.querySelectorAll('.reader-tools, .speech-bar')
      return [...bars].filter(bar => {
        const { x, right } = bar.getBoundingClientRect()
        return bar.scrollWidth > bar.clientWidth + 1 || [...bar.querySelectorAll('button,select')].some(item => {
          const box = item.getBoundingClientRect()
          return box.width > 0 && (box.left < x - 1 || box.right > right + 1 || box.width < 23)
        })
      }).map(el => el.className)
    })
    if (broken.length) issues.push(width + ' ' + broken.join(' '))
    if (width === 1440 || width === 390 || width === 320) {
      await page.screenshot({ path: info.outputPath('speech-' + width + '.png') })
    }
  }
  expect(issues).toEqual([])
  await page.setViewportSize({ width: 1280, height: 860 })
  await button(page, 'Focus mode').click()
  await button(page, 'Pause').click()
  await button(page, 'Close read aloud').click()
  await expect(button(page, 'Read aloud')).toBeVisible()
})

test('waits for a local voice and recovers if a saved voice is no longer installed', async ({ page }) => {
  await device(page)
  await openPaper(page)
  await button(page, 'Read aloud').click()
  await page.getByLabel('Reading voice').selectOption('th')
  await page.reload()
  await page.evaluate(() => {
    const get = speechSynthesis.getVoices.bind(speechSynthesis)
    speechSynthesis.getVoices = () => get().filter(v => !v.localService)
    Object.assign(window, { install: () => {
      speechSynthesis.getVoices = () => get().filter(v => v.lang !== 'th-TH')
      speechSynthesis.dispatchEvent(new Event('voiceschanged'))
    } })
  })
  await button(page, 'Read aloud').click()
  await expect(button(page, 'Play')).toBeDisabled()
  await expect(page.getByText(/Install a voice/)).toBeVisible()
  await page.evaluate(() => (window as Window & { install?: () => void }).install!())
  await expect(button(page, 'Play')).toBeEnabled()
  await expect(page.getByLabel('Reading voice')).toHaveValue('')
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.at(0), { timeout: 2200 }).toContain('Samantha | en-US')
  await button(page, 'Pause').click()
  await page.getByLabel('Reading speed').selectOption('1.5')
  await button(page, 'Next passage').click()
  await expect.poll(async () => (await spoken(page))?.at(-1)).toBe('cancel')
  await button(page, 'Resume reading').click()
  await expect.poll(async () => (await spoken(page))?.at(-1)).toContain('1.5 | A small sample')
})

test('Select only can read a passage without making a highlight or using configured AI', async ({ page }) => {
  await device(page)
  await openPaper(page)
  await configure(page)
  const sent: string[] = []
  page.on('request', request => { if (request.method() === 'POST') sent.push(request.url()) })
  await button(page, 'Select text without highlighting').click()
  await dragOver(page, 'A small sample')
  await button(page, 'Read aloud').click()
  await expect(page.getByLabel('Read from')).toHaveValue('selection')
  await button(page, 'Play').click()
  await expect.poll(() => spoken(page)).toEqual(['Samantha | en-US | 1 | A small sample limits the conclusions.'])
  await finish(page)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
  expect(sent).toEqual([])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('A small sample')
})

test('the line guide can read just its chosen line or follow continuous playback', async ({ page }) => {
  await device(page)
  await openPaper(page)
  await button(page, 'Reading guide').click()
  await page.getByRole('radio', { name: 'Line by line', exact: true }).check()
  await button(page, 'Start guide').click()
  await button(page, 'Next line').click()
  await expect(page.locator('.line-preview')).toContainText('A small sample')
  await button(page, 'Read aloud').click()
  const scope = page.getByLabel('Read from')
  await expect(scope).toHaveValue('line')
  await button(page, 'Play').click()
  await expect.poll(() => spoken(page)).toEqual(['Samantha | en-US | 1 | A small sample limits the conclusions.'])
  await finish(page)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(page.locator('.line-preview')).toContainText('A small sample')
  await scope.selectOption('paper')
  await button(page, 'Play').click()
  await expect(page.locator('.line-preview')).toContainText('Evidence from')
  await finish(page)
  await expect(page.locator('.line-preview')).toContainText('A small sample')
  await finish(page)
  await expect(page.locator('.line-preview')).toContainText('Other private material')
  await finish(page)
  await expect(page.locator('.line-preview')).toContainText('Next page with a new topic.')
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
})

test('handles a voice failure, retries with the chosen device voice, and ignores late speech events', async ({ page }) => {
  await device(page)
  await openPaper(page)
  await button(page, 'Read aloud').click()
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.length).toBe(1)
  await page.evaluate(() => (window as Window & { fail?: () => void }).fail!())
  await expect(page.getByRole('status')).toContainText('Choose another local voice')
  await page.getByLabel('Reading voice').selectOption('th')
  await button(page, 'Play').click()
  await expect.poll(async () => (await spoken(page))?.at(-1)).toContain('Kanya | th-TH')
  await button(page, 'Stop reading').click()
  await finish(page)
  await expect(button(page, 'Play')).toBeVisible()
  expect((await spoken(page))?.at(-1)).toBe('cancel')
})

test('leaves reading available when the speech API is disabled', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }))
  await openPaper(page)
  await button(page, 'Read aloud').click()
  await expect(page.getByText(/No local voices/)).toBeVisible()
  await expect(button(page, 'Play')).toBeDisabled()
  await button(page, 'Close read aloud').click()
  await button(page, 'Next page').click()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
})

test('uses installed macOS voices, prefers enhanced speech and pauses without replaying', async ({ page }) => {
  await device(page)
  await page.addInitScript(() => {
    const voice = { name: 'Sam', lang: 'en-US', voiceURI: 'compact', localService: true, default: true, quality: 'Standard' }
    let finish: (() => void) | undefined
    const bridge = {
      async postMessage({ action, id, voiceURI, text, rate }: { action: string, id: number, voiceURI?: string, text?: string, rate?: number }) {
        if (action === 'voices') return { voices: [voice,
          { ...voice, name: 'Ava', voiceURI: 'clear', quality: 'Enhanced', default: false },
          { ...voice, name: 'Cloud', voiceURI: 'cloud', quality: 'Premium', localService: false },
        ] }
        const log = (window as Window & { spoken?: string[] }).spoken!
        if (action === 'speak') {
          log.push([voiceURI, rate, text].join(' | '))
          window.dispatchEvent(new CustomEvent('researchpal-speech-boundary', {
            detail: { id, offset: 0, length: text!.split(' ')[0]!.length },
          }))
          return new Promise<void>(resolve => { finish = resolve })
        }
        log.push(action)
        if (action === 'cancel') finish?.()
      },
    }
    Object.assign(window, { webkit: { messageHandlers: { researchPalSpeech: bridge } } })
  })
  await openPaper(page)
  await button(page, 'Read aloud').click()
  await expect(page.getByLabel('Reading voice')).toContainText('Ava · en-US · Enhanced')
  await expect(page.getByLabel('Reading voice')).not.toContainText('Cloud')
  await button(page, 'Play').click()
  await expect.poll(() => spoken(page)).toEqual(['clear | 1 | Evidence from the first trial'])
  await expect(page.locator('.speech-caption mark')).toHaveText('Evidence', { timeout: 2000 })
  await button(page, 'Pause').click()
  await button(page, 'Resume reading').click()
  await button(page, 'Next passage').click()
  await expect.poll(() => spoken(page)).toEqual(['clear | 1 | Evidence from the first trial',
    'pause', 'resume', 'cancel', 'clear | 1 | A small sample limits the conclusions.'])
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('researchpal-speech-boundary', { detail: { id: 2, offset: 2, length: 5 } }))
    window.dispatchEvent(new CustomEvent('researchpal-speech-boundary', { detail: { id: 1, offset: 0, length: 8 } }))
  })
  await expect(page.locator('.speech-caption mark')).toHaveText('small')
  await button(page, 'Stop reading').click()
  await page.getByLabel('Reading voice').selectOption('compact')
  await button(page, 'Preview voice').click({ timeout: 2000 })
  await expect.poll(async () => (await spoken(page))?.at(-1)).toContain('compact | 1 | ')
  await expect(page.locator('.speech-focus')).toHaveCount(0)
  await button(page, 'Close read aloud').click()
  await expect.poll(async () => (await spoken(page))?.at(-1)).toBe('cancel')
  await expect(page.locator('.speech-focus')).toHaveCount(0)
})

test('listens to a saved explanation directly from the assistant without contacting AI', async ({ page }) => {
  const sent: string[] = []
  page.on('request', req => { if (req.method() === 'POST') sent.push(req.url()) })
  await device(page)
  await page.goto('/')
  const answer = await page.locator('.answer').innerText()
  await button(page, 'Listen to explanation').click({ timeout: 2000 })
  await expect(page.getByLabel('Read from')).toHaveValue('answer')
  await expect.poll(async () => (await spoken(page))?.length).toBe(1)
  expect(answer).toContain((await spoken(page))![0]!.split(' | ')[3])
  await button(page, 'Close read aloud').click()
  await button(page, 'Read aloud').click()
  await expect(button(page, 'Play')).toBeEnabled()
  await expect(page.getByLabel('Read from')).toHaveValue('paper')
  expect((await spoken(page))?.at(-1)).toBe('cancel')
  expect(sent).toEqual([])
})

test('reads the current unsaved AI Guide explanation with a local voice and no additional provider call', async ({ page }) => {
  await device(page)
  const requests: string[] = []
  page.on('request', r => { if (r.method() === 'POST') requests.push(new URL(r.url()).pathname) })
  await page.route('**/api/skim', route => route.fulfill({
    json: { highlights: [{ id: 1, category: 'goal', explanation: 'หาคำตอบเกี่ยวกับการเรียนรู้' }] },
  }))
  await openPaper(page)
  await configure(page)
  await button(page, 'AI Guide').click()
  await button(page, 'Start skimming').click()
  await button(page, 'Listen to explanation').click()
  await expect.poll(() => spoken(page)).toContain('Kanya | th-TH | 1 | หาคำตอบเกี่ยวกับการเรียนรู้')
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
  expect(requests).toEqual(['/api/skim'])
})
