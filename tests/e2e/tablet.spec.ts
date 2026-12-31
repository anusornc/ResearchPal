import { expect, test } from '@playwright/test'
import { localPaper } from './helpers.ts'

test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } })

test('pinching changes PDF scale without a highlight, then pen drag selects real text', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Choose PDF file').setInputFiles(await localPaper())
  const line = page.locator('.textLayer span').filter({ hasText: 'A small sample' }).first()
  await expect(line).toBeVisible()
  const before = await line.boundingBox()
  const session = await page.context().newCDPSession(page)
  const fingers = (radius: number) => [-radius, radius].map((x, id) => ({ x: x + 360, y: 320, id }))
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(90) })
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(120) })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(async () => (await line.boundingBox())?.width ?? 0).toBeGreaterThan(before!.width * 1.2)
  await expect(page.locator('[data-highlight]')).toHaveCount(0)
  const box = (await line.boundingBox())!
  const pen = async (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number) => {
    await session.send('Input.dispatchMouseEvent', {
      type, x, y: box.y + box.height / 2, pointerType: 'pen', button: 'left', buttons: type === 'mouseReleased' ? 0 : 1,
    })
  }
  await pen('mousePressed', box.x - 1)
  await pen('mouseMoved', box.x + box.width + 1)
  await pen('mouseReleased', box.x + box.width + 1)
  await expect(page.locator('blockquote')).toHaveText('A small sample limits the conclusions.')
  await expect(page.locator('[data-highlight]')).toHaveCount(1)
  await page.setViewportSize({ width: 820, height: 1180 })
  await expect(page.locator('[data-highlight]')).toHaveCount(1)
})
