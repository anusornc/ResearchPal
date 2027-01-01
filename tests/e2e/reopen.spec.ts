import { expect, test, type Page } from '@playwright/test'
import { localPaper, useFileInput } from './helpers.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slot = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

async function visit(page: Page, file: Awaited<ReturnType<typeof localPaper>>) {
  await page.getByLabel('Choose PDF file').setInputFiles(file)
  await expect(page.getByTitle(file.name, { exact: true })).toBeVisible()
}

async function returnToReader(page: Page) {
  await page.goto('about:blank')
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Continue reading' })).toBeVisible()
}

test('clicking a previous paper name in Library from Continue reading opens its saved copy on page 2', async ({ page }, info) => {
  const paper = await localPaper()
  await page.goto('/')
  await visit(page, paper)
  await button(page, 'Next page').click()
  await button(page, 'Bookmark page 2').click()
  await button(page, 'Library').click()
  await button(page, 'Keep PDF in this browser').click()
  await expect(page.getByText('PDF saved')).toBeVisible()
  await button(page, 'Close library').click()
  await visit(page, { ...paper, name: 'Second study.pdf', buffer: Buffer.concat([paper.buffer, Buffer.from('\n% second')]) })
  await returnToReader(page)
  await button(page, 'Library').click()
  await expect(slot(page, paper.name).getByText('PDF saved')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: info.outputPath('library.png') })
  await slot(page, paper.name).getByText(paper.name, { exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTitle(paper.name, { exact: true })).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(button(page, 'Remove bookmark from page 2')).toBeVisible()
})

test('the large paper card on Continue reading lets the reader select the original file', async ({ page }) => {
  await useFileInput(page)
  const paper = await localPaper()
  await page.goto('/')
  await visit(page, paper)
  await button(page, 'Next page').click()
  await returnToReader(page)
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByText(paper.name, { exact: true }).click(),
  ])
  await picker.setFiles(paper)
  await expect(page.getByLabel('Page number')).toHaveValue('2')
})

test('a notes-only selection stays on the requested paper through cancel and retry', async ({ page }) => {
  await useFileInput(page)
  const older = await localPaper()
  const latest = { ...older, name: 'More recent.pdf', buffer: Buffer.concat([older.buffer, Buffer.from('\n% revised')]) }
  await page.goto('/')
  await visit(page, older)
  await button(page, 'Next page').click()
  await button(page, 'Bookmark page 2').click()
  await visit(page, latest)
  await returnToReader(page)
  const keep = page.getByRole('checkbox', { name: /Keep PDF/ })
  await keep.check()
  await button(page, 'Library').click()
  const [first] = await Promise.all([
    page.waitForEvent('filechooser'),
    slot(page, older.name).getByText('Page 2 of 2').click(),
  ])
  await first.setFiles([])
  await expect(page.getByRole('main')).toContainText(older.name)
  await expect(page.getByRole('main')).toContainText('Page 2 of 2')
  await expect(keep).not.toBeChecked()
  const pick = async (file: typeof older) => {
    const [retry] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Choose PDF').click()])
    await retry.setFiles(file)
  }
  await pick(latest)
  await expect(page.getByRole('alert')).toContainText('different PDF')
  await expect(page.getByRole('main')).toContainText(older.name)
  await keep.check()
  await pick({ ...older, name: 'Same paper renamed.pdf' })
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(button(page, 'Remove bookmark from page 2')).toBeVisible()
  await page.goto('about:blank')
  await page.goto('/')
  await expect(page.getByTitle('Same paper renamed.pdf')).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
})

test('the current paper accepts Enter and stays separate from export and delete actions', async ({ page }) => {
  const paper = await localPaper()
  await page.goto('/')
  await visit(page, paper)
  await button(page, 'Next page').click()
  await button(page, 'Library').click()
  const entry = slot(page, paper.name)
  const title = entry.getByRole('button', { name: /Return to/ })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    entry.getByRole('button', { name: /Export Markdown/ }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.md$/)
  await expect(title).toBeVisible()
  await entry.getByRole('button', { name: /Remove from library/ }).click()
  await expect(title).toBeDisabled()
  await button(page, 'Cancel').click()
  await title.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel('Page number')).toHaveValue('2')
})

test.describe('small touch screens', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 670 } })
  test('shows which papers need a file and accepts a tap on the paper title', async ({ page }, info) => {
    await useFileInput(page)
    const paper = { ...await localPaper(), name: 'Experiments-in-Long-Term-Memory-and-Learning-2026.pdf' }
    await page.goto('/')
    await visit(page, paper)
    await button(page, 'Next page').tap()
    await returnToReader(page)
    await button(page, 'Library').tap()
    const entry = slot(page, paper.name)
    await expect(entry.getByText('Notes only')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: info.outputPath('library-phone.png') })
    expect(await page.locator('.paper-list').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      entry.getByText(paper.name, { exact: true }).tap(),
    ])
    await chooser.setFiles(paper)
    await expect(page.getByLabel('Page number')).toHaveValue('2')
  })
})

test('switching between selected files in a session reopens the right PDF directly even without browser file handles', async ({ page }) => {
  await useFileInput(page)
  const first = await localPaper()
  const second = { ...first, name: 'Second study.pdf', buffer: Buffer.concat([first.buffer, Buffer.from('\n% second')]) }
  await page.goto('/')
  await visit(page, first)
  await button(page, 'Next page').click()
  await button(page, 'Bookmark page 2').click()
  await visit(page, second)
  let prompts = 0
  page.on('filechooser', chooser => { prompts++; void chooser.setFiles([]) })
  await button(page, 'Library').click()
  await slot(page, first.name).getByText(first.name, { exact: true }).click()
  await expect(page.getByTitle(first.name, { exact: true })).toBeVisible({ timeout: 2500 })
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(button(page, 'Remove bookmark from page 2')).toBeVisible()
  await button(page, 'Library').click()
  await slot(page, second.name).getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(page.getByTitle(second.name, { exact: true })).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('1')
  expect(prompts).toBe(0)
  expect(await page.evaluate(async () => {
    const request = indexedDB.open('researchpal')
    const db = await new Promise<IDBDatabase>(resolve => { request.onsuccess = () => resolve(request.result) })
    const count = db.transaction('files').objectStore('files').count()
    const size = await new Promise<number>(resolve => { count.onsuccess = () => resolve(count.result) })
    db.close()
    return size
  })).toBe(0)
})

test('Mac users can reconnect older notes in one selection, matching content rather than filenames', async ({ page }, info) => {
  await useFileInput(page)
  const first = await localPaper()
  const second = { ...first, name: 'Second study.pdf', buffer: Buffer.concat([first.buffer, Buffer.from('\n% second')]) }
  const other = { ...first, buffer: Buffer.concat([first.buffer, Buffer.from('\n% different')]) }
  await page.goto('/')
  await visit(page, first)
  await button(page, 'Next page').click()
  await visit(page, second)
  await returnToReader(page)
  const links = await page.evaluateHandle(() => {
    const calls: string[] = []
    Object.defineProperty(window, 'webkit', { value: { messageHandlers: {
      researchPalFiles: {
        postMessage: async (request: { action: string, name: string, index: string }) => {
          if (request.action !== 'remember') return true
          calls.push(request.name + ' at ' + request.index)
          return crypto.randomUUID()
        },
      },
    } } })
    return calls
  })
  await button(page, 'Library').click()
  await expect(button(page, 'Link PDFs')).toBeVisible({ timeout: 1700 })
  await page.screenshot({ path: info.outputPath('mac-link-originals.png') })
  const [choice] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Link PDFs').click()])
  expect(choice.isMultiple()).toBe(true)
  await choice.setFiles([other, { ...first, name: 'New name.pdf' }, second])
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Linked 2 PDFs')
  await expect(dialog).toContainText('1 skipped')
  expect(await links.jsonValue()).toEqual(['New name.pdf at 1', 'Second study.pdf at 2'])
  await expect(dialog.getByRole('article')).toHaveCount(2)
  await expect(slot(page, first.name)).toContainText('Page 2 of 2')
  for (const item of [first, second]) {
    await expect(slot(page, item.name)).toContainText('Linked PDF')
    await expect(slot(page, item.name).getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  }
  await button(page, 'Close library').click()
  await expect(page.getByRole('main')).toContainText(second.name)
  await expect(button(page, 'Resume')).toBeVisible({ timeout: 1500 })
  await expect(button(page, 'Choose PDF')).toHaveCount(0)
  await button(page, 'Library').click()
  await button(page, 'Forget file link for ' + second.name).click()
  await expect(slot(page, second.name)).toContainText('Notes only')
  await button(page, 'Close library').click()
  await expect(button(page, 'Choose PDF')).toBeVisible()
  await expect(button(page, 'Resume')).toHaveCount(0)
})
