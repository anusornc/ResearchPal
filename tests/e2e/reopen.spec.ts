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
