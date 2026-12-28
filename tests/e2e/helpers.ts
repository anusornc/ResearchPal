import { expect, type Page } from '@playwright/test'
import { PDFDocument, StandardFonts } from 'pdf-lib'

export async function localPaper() {
  const document = await PDFDocument.create()
  const font = await document.embedFont(StandardFonts.TimesRoman)
  const page = document.addPage([612, 792])
  page.drawText('Evidence from the first trial', { x: 64, y: 680, size: 20, font })
  page.drawText('A small sample limits the conclusions.', { x: 64, y: 620, size: 16, font })
  page.drawText('Other private material', { x: 64, y: 584, size: 16, font })
  document.addPage([612, 792]).drawText('Next page with a new topic.', { x: 72, y: 700, size: 18, font })
  return { name: 'A private paper.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) }
}

export async function dragOver(page: Page, fragment: string) {
  const line = page.locator('.textLayer span').filter({ hasText: fragment }).first()
  await expect(line).toBeVisible()
  const box = (await line.boundingBox())!
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
}

export async function configure(page: Page, provider = 'openai', auto = true) {
  await page.getByRole('button', { name: 'AI settings', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('AI provider').selectOption(provider)
  await dialog.locator('#key').fill('test-api-key-do-not-store')
  await dialog.getByLabel('Explanation language').selectOption('Thai')
  await dialog.getByRole('checkbox', { name: /I allow/ }).check()
  if (auto) await dialog.getByRole('switch').click()
  await dialog.getByRole('button', { name: /Save/ }).click()
  await expect(dialog).not.toBeVisible()
}

// Exercise the file-input fallback used by browsers without file linking.
// Playwright's 'filechooser' event only covers <input type="file">.
export async function useFileInput(page: Page) {
  await page.context().addInitScript(() => Object.defineProperty(window, 'showOpenFilePicker', { value: undefined }))
}
