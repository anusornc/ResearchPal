import { chromium, expect, test, type Page } from '@playwright/test'
import { readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { localPaper } from './helpers.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const row = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

// Drop a physical test file so the browser grants a real read-only file handle.
async function drop(page: Page, path: string) {
  await page.bringToFront()
  // Target the static header while PDF.js is drawing the page underneath it.
  const target = page.locator('header .brand')
  await target.hover()
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const client = await page.context().newCDPSession(page)
  const data = { items: [], files: [path], dragOperationsMask: 1 }
  for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop'] as const) {
    await client.send('Input.dispatchDragEvent', { type, x, y, data })
    if (type === 'dragOver') await expect(page.getByText('Drop your PDF here')).toBeVisible()
  }
  await expect(page.getByTitle(basename(path), { exact: true })).toBeVisible()
  await client.detach()
}

test('an existing PDF opens from the list without choosing the file again', async ({ page: reader, context }, info) => {
  const file = await localPaper()
  const path = info.outputPath(file.name)
  await writeFile(path, file.buffer)
  await reader.goto('/')
  await expect(button(reader, 'Open PDF')).toBeVisible()
  await drop(reader, path)
  await button(reader, 'Next page').click()
  await button(reader, 'Bookmark page 2').click()
  await reader.getByLabel('Choose PDF file').setInputFiles({
    ...file, name: 'Another article.pdf', buffer: Buffer.concat([file.buffer, Buffer.from('\n% other paper')]),
  })
  await expect(reader.getByTitle('Another article.pdf')).toBeVisible()
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Continue reading' })).toBeVisible()
  let pickers = 0
  page.on('filechooser', () => { pickers++ })
  await page.evaluate(() => Object.defineProperty(window, 'showOpenFilePicker', {
    value: () => { throw new Error('Unexpected request to locate the original file') },
  }))
  await button(page, 'Library').click()
  await row(page, file.name).getByText(file.name, { exact: true }).click()
  await expect(page.getByTitle(file.name, { exact: true })).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(button(page, 'Remove bookmark from page 2')).toBeVisible()
  expect(pickers).toBe(0)
})

// Stand in for the OS dialog. Storage, permission checks, getFile(), digest
// matching and PDF rendering all use browser implementations.
async function picker(page: Page, paper?: Awaited<ReturnType<typeof localPaper>>) {
  return page.evaluateHandle(async selected => {
    const calls: boolean[] = []
    const directory = await navigator.storage.getDirectory()
    const handle = selected ? await directory.getFileHandle(selected.name, { create: true }) : null
    if (selected && handle) {
      const writer = await handle.createWritable()
      await writer.write(new Uint8Array(selected.bytes))
      await writer.close()
    }
    Object.defineProperty(window, 'showOpenFilePicker', {
      configurable: true,
      value: async () => {
        calls.push(navigator.userActivation.isActive)
        if (!handle) throw new DOMException('Cancelled', 'AbortError')
        return [handle]
      },
    })
    return calls
  }, paper && { name: paper.name, bytes: [...paper.buffer] })
}

test('choosing a notes-only original links it once for startup without storing its bytes or exporting its link', async ({ page, context }, info) => {
  const paper = await localPaper()
  await page.goto('/')
  await page.getByLabel('Choose PDF file').setInputFiles(paper)
  await expect(page.getByTitle(paper.name)).toBeVisible()
  await button(page, 'Next page').click()
  await button(page, 'Bookmark page 2').click()
  await page.goto('about:blank')
  await page.goto('/')
  const asks = await picker(page, paper)
  await button(page, 'Library').click()
  await row(page, paper.name).getByText('Notes only').click()
  await expect(page.getByTitle(paper.name)).toBeVisible()
  expect(await asks.jsonValue()).toEqual([true])
  await page.close()

  const fresh = await context.newPage()
  await fresh.goto('/')
  await expect(fresh.getByTitle(paper.name)).toBeVisible()
  await expect(fresh.getByLabel('Page number')).toHaveValue('2')
  await expect(button(fresh, 'Remove bookmark from page 2')).toBeVisible()
  await button(fresh, 'Library').click()
  const item = row(fresh, paper.name)
  await expect(item.getByText('Linked PDF')).toBeVisible()
  await expect(item.getByText('PDF saved')).toHaveCount(0)
  await expect(button(fresh, 'Keep PDF in this browser')).toBeVisible()
  await fresh.screenshot({ path: info.outputPath('linked-paper.png') })
  const [download] = await Promise.all([
    fresh.waitForEvent('download'),
    item.getByRole('button', { name: /Download backup/ }).click(),
  ])
  const backup = await readFile(await download.path(), 'utf8')
  expect(backup).not.toMatch(/"linked"|"handle"|"kept"|%PDF|Other private material/)
  await item.getByRole('button', { name: /Forget file link/ }).click()
  await expect(item.getByText('Linked PDF')).toHaveCount(0)
  await fresh.reload()
  await expect(fresh.getByRole('heading', { name: 'Continue reading' })).toBeVisible()
  await expect(fresh.getByRole('main')).toContainText('1 bookmark')
})

for (const change of ['move', 'delete', 'replace'] as const) {
  test('a real disk file that changed after a ' + change + ' prompts for the original and accepts its new location', async ({ page }, info) => {
    const paper = await localPaper()
    const path = info.outputPath(paper.name)
    await writeFile(path, paper.buffer)
    await page.goto('/')
    await expect(button(page, 'Open PDF')).toBeVisible()
    await drop(page, path)
    await button(page, 'Next page').click()
    await button(page, 'Bookmark page 2').click()
    await page.getByRole('button', { name: /Document menu/ }).click()
    await button(page, 'Open sample paper').click()
    await expect(page.getByRole('button', { name: /Document menu, The Spacing Effect/ })).toBeVisible()
    if (change === 'move') await rename(path, info.outputPath('Elsewhere.pdf'))
    if (change === 'delete') await unlink(path)
    if (change === 'replace') await writeFile(path, Buffer.concat([paper.buffer, Buffer.from('\n% another revision')]))
    let extraDialogs = 0
    page.on('filechooser', () => { extraDialogs++ })
    const cancelled = await picker(page)
    await button(page, 'Library').click()
    await row(page, paper.name).getByText(paper.name).click()
    await expect.poll(() => cancelled.jsonValue()).toEqual([true])
    await expect(page.getByRole('button', { name: /Document menu, The Spacing Effect/ })).toBeVisible()
    const renamed = { ...paper, name: 'Restored original.pdf' }
    const asks = await picker(page, renamed)
    await button(page, 'Library').click()
    await button(page, 'Resume').click()
    await expect(page.getByTitle(renamed.name)).toBeVisible()
    expect(await asks.jsonValue()).toEqual([true])
    expect(extraDialogs).toBe(0)
    await page.reload()
    await expect(page.getByTitle(renamed.name)).toBeVisible()
    await expect(page.getByLabel('Page number')).toHaveValue('2')
    await expect(button(page, 'Remove bookmark from page 2')).toBeVisible()
  })
}

test('a permission renewal waits for Resume and requests read access without a file picker', async ({ page }, info) => {
  const paper = await localPaper()
  await page.goto('/')
  const selected = await picker(page, paper)
  await button(page, 'Open PDF').click()
  await expect(page.getByTitle(paper.name)).toBeVisible()
  expect(await selected.jsonValue()).toEqual([true])
  await button(page, 'Next page').click()

  // Simulate an expired one-time browser grant. The PDF handle stays real.
  await page.addInitScript(() => {
    const handle = FileSystemFileHandle.prototype
    Object.defineProperty(handle, 'queryPermission', { value: async () => 'prompt' })
    Object.defineProperty(handle, 'requestPermission', {
      value: async ({ mode }: { mode: string }) => {
        sessionStorage.setItem('permission-request', mode + ':' + navigator.userActivation.isActive)
        return 'granted'
      },
    })
  })
  await page.reload()
  await expect(button(page, 'Resume')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('permission-request'))).toBeNull()
  await page.screenshot({ path: info.outputPath('permission.png') })
  const unexpected = await picker(page)
  await button(page, 'Resume').click()
  await expect(page.getByTitle(paper.name)).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  expect(await page.evaluate(() => sessionStorage.getItem('permission-request'))).toBe('read:true')
  expect(await unexpected.jsonValue()).toEqual([])
})

test('declining read access leaves a way to reconnect and rejects a different revision', async ({ page }) => {
  const paper = await localPaper()
  await page.goto('/')
  await picker(page, paper)
  await button(page, 'Open PDF').click()
  await expect(page.getByTitle(paper.name)).toBeVisible()
  await button(page, 'Next page').click()
  await button(page, 'Bookmark page 2').click()
  await page.addInitScript(() => {
    const handle = FileSystemFileHandle.prototype
    Object.defineProperty(handle, 'queryPermission', { value: async () => 'prompt' })
    Object.defineProperty(handle, 'requestPermission', { value: async () => 'denied' })
  })
  await page.reload()
  const requests = await picker(page, {
    ...paper, name: 'A different paper.pdf', buffer: Buffer.concat([paper.buffer, Buffer.from('\n% revised')]),
  })
  await button(page, 'Resume').click()
  await expect(page.getByRole('alert')).toContainText('Read access')
  expect(await requests.jsonValue()).toEqual([])
  await button(page, 'Choose PDF instead').click()
  await expect(page.getByRole('alert')).toContainText('different PDF')
  expect(await requests.jsonValue()).toEqual([true])
  await expect(page.getByRole('main')).toContainText(paper.name)
  await picker(page, { ...paper, name: 'A matching copy.pdf' })
  await button(page, 'Choose PDF instead').click()
  await expect(page.getByTitle('A matching copy.pdf')).toBeVisible()
  await expect(page.getByLabel('Page number')).toHaveValue('2')
  await expect(button(page, 'Remove bookmark from page 2')).toBeVisible()
})

// A persistent profile models regular Edge/Chrome permission lifetimes, unlike
// the temporary private contexts used in the other browser tests.
test('a linked PDF stays readable in a second tab and survives a browser restart', async ({ baseURL, launchOptions }, info) => {
  const path = info.outputPath('Remember this paper.pdf')
  const paper = { ...await localPaper(), name: basename(path) }
  await writeFile(path, paper.buffer)
  const profile = info.outputPath('isolated-profile')
  const start = () => chromium.launchPersistentContext(profile, {
    ...launchOptions, channel: info.project.use.channel, baseURL, headless: true,
  })
  let context = await start()
  try {
    const reader = context.pages()[0]!
    await reader.goto('/')
    await reader.getByRole('checkbox', { name: /I agree/ }).check()
    await button(reader, 'Accept and continue').click()
    await drop(reader, path)
    await button(reader, 'Next page').click()
    await button(reader, 'Bookmark page 2').click()
    await button(reader, 'Library').click()
    await expect(row(reader, basename(path)).getByText('Linked PDF')).toBeVisible()
    await button(reader, 'Close library').click()
    // Exercise an idle reader after the browser has collected unused objects.
    await reader.requestGC()
    await reader.requestGC()
    const other = await context.newPage()
    await other.goto('/')
    const blocked = other.getByRole('alert').filter({ hasText: 'browser blocked read access' })
    await expect(other.getByTitle(paper.name).or(blocked)).toBeVisible()
    // Chromium's headless shell can deny all disk access in a persistent
    // profile. Only an explicit denial should send the reader to Choose PDF.
    if (await blocked.isVisible()) {
      await picker(other, paper)
      await button(other, 'Choose PDF').click()
      await expect(other.getByTitle(paper.name)).toBeVisible()
    }
    await expect(other.getByLabel('Page number')).toHaveValue('2')
    await expect(button(other, 'Remove bookmark from page 2')).toBeVisible()
    await other.close()
    await reader.reload()
    await expect(reader.getByTitle(paper.name)).toBeVisible()
    await expect(reader.getByLabel('Page number')).toHaveValue('2')
    await context.close()

    context = await start()
    const fresh = context.pages()[0]!
    await fresh.goto('/')
    const opened = fresh.getByTitle(paper.name)
    // A new session may need a read permission, never an initial file search.
    await expect(opened.or(button(fresh, 'Resume'))).toBeVisible()
    if (await opened.isVisible()) {
      await expect(fresh.getByLabel('Page number')).toHaveValue('2')
      await expect(button(fresh, 'Remove bookmark from page 2')).toBeVisible()
    } else {
      await expect(fresh.getByRole('main')).toContainText('Page 2 of 2')
      await expect(fresh.getByRole('main')).toContainText('1 bookmark')
    }
  } finally {
    await context.close()
    await rm(profile, { recursive: true, force: true })
  }
})
