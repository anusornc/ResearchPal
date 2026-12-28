import { expect, test } from '@playwright/test'

for (const [width, height] of [[1440, 960], [1280, 800], [1024, 740], [890, 768], [768, 1024], [726, 960], [390, 844], [320, 640]] as const) {
  test('reader controls fit at ' + width + 'px', async ({ page }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.locator('.textLayer').first()).toContainText('The Spacing Effect in Human Memory')
    await page.evaluate(() => document.fonts.ready)
    await expect.poll(() => page.locator('.surface canvas').first().evaluate(c => {
      const canvas = c as HTMLCanvasElement
      return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 !== 3 && v < 100)
    })).toBe(true)
    const fit = await page.locator('.reader-tools').evaluate(el => el.clientWidth >= el.scrollWidth - 1)
    await page.screenshot({ path: testInfo.outputPath('reader.png') })
    expect(fit).toBe(true)
    if (width <= 860) {
      await page.getByRole('button', { name: 'Open assistant' }).click()
      await page.screenshot({ path: testInfo.outputPath('assistant.png') })
    }
    await expect(page.locator('blockquote')).toBeVisible()
    for (const selector of ['.topbar', '.panel-head', '.tabs']) {
      expect(await page.locator(selector).evaluate(el => el.clientWidth >= el.scrollWidth - 1), selector).toBe(true)
    }
    await page.getByRole('button', { name: 'AI settings', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('settings.png') })
    if (width === 1440) {
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('AI provider').selectOption('thaillm')
      await dialog.getByLabel('Explanation language').selectOption('Thai')
      await expect(dialog.getByLabel('Model ID')).toHaveValue('pathumma-thaillm-qwen3-8b-think-3.0.0')
      await expect(dialog.locator('#key')).toHaveValue('')
      await page.screenshot({ path: testInfo.outputPath('thaillm.png') })
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).not.toBeVisible()
    expect(errors).toEqual([])
  })
}
