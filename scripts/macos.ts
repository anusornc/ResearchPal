import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

if (process.platform !== 'darwin') throw new Error('Build ResearchPal.app on macOS with Apple Command Line Tools.')
const run = (tool: string, ...args: string[]) => execFileSync(tool, args, { stdio: 'inherit' })
const smoke = process.argv.includes('--smoke')
// Cache only the archive. Verify it before every extraction, including offline builds.
function standaloneNode(directory: string) {
  if (process.env.RESEARCHPAL_NODE_ROOT) return resolve(process.env.RESEARCHPAL_NODE_ROOT)
  const arch = process.arch
  if (arch !== 'arm64' && arch !== 'x64') throw new Error('Unsupported Mac architecture')
  const checksum = {
    arm64: 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
    x64: '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
  }
  const version = 'v24.24.0'
  const root = 'node-' + version + '-darwin-' + arch
  const archive = resolve('tmp', root + '.tar.gz')
  const cached = existsSync(archive)
  const source = cached ? archive : join(directory, 'runtime.tar.gz')
  if (!cached) run('curl', '-fsSL', '--proto', '=https', '--max-time', '180', '-o', source,
    'https://nodejs.org/dist/' + version + '/' + root + '.tar.gz')
  if (createHash('sha256').update(readFileSync(source)).digest('hex') !== checksum[arch]) {
    throw new Error('Unexpected Node archive checksum. Check the archive at ' + source)
  }
  if (!cached) renameSync(source, archive)
  run('tar', '-xzf', archive, '-C', directory, root + '/bin/node', root + '/LICENSE')
  return join(directory, root)
}

function checkRuntime(runtime: string) {
  const node = join(runtime, 'bin/node')
  const links = execFileSync('otool', ['-L', node], { encoding: 'utf8' }).trim().split('\n').slice(1)
  if (!existsSync(join(runtime, 'LICENSE')) || links.some(line => !/^\s+\/(usr\/lib|System\/Library)\//.test(line))) {
    throw new Error('Set RESEARCHPAL_NODE_ROOT to an extracted standalone Node distribution with bin/node and LICENSE. See README.md.')
  }
  execFileSync(node, ['--experimental-strip-types', '-e', `
    const [major, minor] = process.versions.node.split('.').map(Number)
    if (major < 22 || (major === 22 && minor < 13)) throw Error('Use Node 22.13 or newer')
  `])
  return node
}

mkdirSync('output', { recursive: true })
mkdirSync('tmp', { recursive: true })
const staging = mkdtempSync(resolve('tmp/macos-'))
const app = join(staging, 'ResearchPal.app')
const contents = join(app, 'Contents')
const resources = join(contents, 'Resources')
const binary = join(contents, 'MacOS/ResearchPal')
const iconset = join(staging, 'ResearchPal.iconset')
const cache = resolve('tmp/modules')
try {
  const runtime = standaloneNode(staging)
  const node = checkRuntime(runtime)
  for (const directory of [resources, dirname(binary), join(contents, 'Helpers'), iconset]) mkdirSync(directory, { recursive: true })
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  const plist = readFileSync('macos/Info.plist', 'utf8').replaceAll('APP_VERSION', version)
  writeFileSync(join(contents, 'Info.plist'), plist)
  run('plutil', '-lint', join(contents, 'Info.plist'))
  run('xcrun', 'swift', '-module-cache-path', cache, 'macos/Icon.swift', iconset)
  run('iconutil', '-c', 'icns', iconset, '-o', join(resources, 'ResearchPal.icns'))
  cpSync(node, join(contents, 'Helpers/node'))
  cpSync(join(runtime, 'LICENSE'), join(resources, 'Node-LICENSE.txt'))
  writeFileSync(join(resources, 'package.json'), '{"type":"module"}')
  for (const file of ['dist', 'server/main.ts', 'server/api.ts', 'server/providers.ts', 'src/shared/contracts.ts']) {
    cpSync(file, join(resources, file), { recursive: true })
  }
  for (const name of ['zod', 'sirv', 'mrmime', 'totalist', '@polka/url',
    'pdfjs-dist/cmaps', 'pdfjs-dist/standard_fonts', 'pdfjs-dist/iccs', 'pdfjs-dist/wasm']) {
    const path = 'node_modules/' + name
    cpSync(path, join(resources, path), { recursive: true })
  }
  const compile = (...extra: string[]) => {
    run('xcrun', 'swiftc', '-swift-version', '6', '-module-cache-path', cache, '-target', process.arch === 'arm64'
      ? 'arm64-apple-macosx26.0' : 'x86_64-apple-macosx26.0', '-O', ...extra, 'macos/main.swift', 'macos/Speech.swift',
      'macos/PDFLinks.swift', '-o', binary)
    run('codesign', '--force', '--sign', '-', app)
    run('codesign', '--verify', '--deep', '--strict', app)
  }
  if (smoke) {
    const fixture = join(resources, 'fixture-provider.ts')
    cpSync('tests/e2e/fixture-provider.ts', fixture)
    compile('-D', 'SMOKE', 'macos/Smoke.swift')
    execFileSync(binary, { stdio: 'inherit', timeout: 60000, killSignal: 'SIGKILL' })
    rmSync(fixture)
  }
  compile()
  const target = resolve('output/ResearchPal.app')
  const previous = join(staging, 'previous.app')
  if (existsSync(target)) renameSync(target, previous)
  try {
    renameSync(app, target)
  } catch (error) {
    if (existsSync(previous)) renameSync(previous, target)
    throw error
  }
  console.log('Built ' + target)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
