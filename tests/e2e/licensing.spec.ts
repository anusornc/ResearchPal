import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('the production reader ships the project license and preserves third-party notices', async ({ request }) => {
  for (const file of ['LICENSE', 'NOTICE', 'ocr/LICENSE', 'ocr/NOTICE']) {
    const response = await request.get('/' + file)
    expect(response.status(), file).toBe(200)
    const original = file.startsWith('ocr/') ? 'public/' + file : file
    expect(await response.body()).toEqual(await readFile(original))
  }

  const notices = await request.get('/docs/THIRD_PARTY.md')
  expect(notices.status()).toBe(200)
  expect(await notices.text()).toContain('[Apache 2.0 license](../ocr/LICENSE)')
})
