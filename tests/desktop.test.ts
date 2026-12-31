import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'

test('desktop reports its own bound origin and exits when the window process disappears', async () => {
  // Unit tests run before Vite on a clean checkout.
  const cwd = mkdtempSync(join(tmpdir(), 'researchpal-'))
  mkdirSync(join(cwd, 'dist'))
  writeFileSync(join(cwd, 'dist/index.html'), 'reader')
  mkdirSync(join(cwd, 'node_modules'))
  symlinkSync(resolve('node_modules/pdfjs-dist'), join(cwd, 'node_modules/pdfjs-dist'), 'dir')
  const child = spawn(process.execPath, ['--experimental-strip-types', resolve('server/main.ts'), '--desktop'], {
    cwd, env: { PORT: '0' }, stdio: 'pipe',
  })
  try {
    const [line] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => { throw new Error('Server exited before binding') }),
    ])
    const origin = line.toString().trim()
    expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:[1-9]\d*$/)
    const response = await fetch(origin + '/pdf-assets/standard_fonts/FoxitSerif.pfb')
    expect(response.ok).toBe(true)
    await response.arrayBuffer()
    const exited = once(child, 'exit')
    child.stdin.end()
    expect((await exited)[0]).toBe(0)
  } finally {
    if (child.exitCode === null) child.kill()
    rmSync(cwd, { recursive: true, force: true })
  }
})
