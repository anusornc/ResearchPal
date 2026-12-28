/** Audit the installed tree offline. --registry compares pinned public npm metadata only. */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

type Package = {
  name: string
  version: string
  integrity: string
  license: string
  dev?: boolean
  optional?: boolean
}
// Match the repository's LF text even on checkouts with CRLF conversion.
const read = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim()
const clean = (value: string) => value.replace(/[ \t]*\r?\n/g, '\n').trim()
const hash = (file: string) => createHash('sha256').update(read(file)).digest('hex')
const { packages } = JSON.parse(read('package-lock.json')) as { packages: Record<string, Package> }
const manifest = JSON.parse(read('package.json'))
const direct = new Set([...Object.keys(manifest.dependencies), ...Object.keys(manifest.devDependencies)])
const dependencies = Object.entries(packages).filter(([path]) => path).map(([path, info]) => ({
  ...info, path, name: path.split('node_modules/').at(-1)!,
}))
const writing = process.argv.includes('--write')
function checkFile(path: string, content: string) {
  if (writing) writeFileSync(path, content)
  else if (read(path) !== content) throw new Error(path + ' is out of date. Review dependency terms, run npm run licenses:refresh and inspect the diff.')
}

const noticePath = 'docs/licenses/'
const overview = normalize(read('docs/THIRD_PARTY.md'))
const extra = new Map<string, string[]>()
let installed = 0
for (const pkg of dependencies) {
  const { name, version, license, path } = pkg
  assert(license && pkg.integrity, 'Missing license or integrity for ' + path)
  if (!existsSync(path + '/package.json')) {
    assert(pkg.optional, 'Run npm ci to install ' + name)
    continue
  }
  installed++
  const actual = JSON.parse(read(path + '/package.json'))
  assert.equal(actual.name, name, path)
  assert.equal(actual.version, version, path)
  assert.equal(actual.license, license, path)
  // Browser bundles can include runtime helpers from these build tools.
  if (pkg.dev && name !== 'vite' && name !== 'rolldown') continue
  const files = readdirSync(path).filter(f => /^(licen[cs]e|copying|notice|copyrightnotice)(\..*)?$/i.test(f)).sort()
  if (!files.length) {
    // These packages refer to an upstream license or a parent package.
    const parent = name.startsWith('@napi-rs/canvas-') ? '@napi-rs/canvas' : name
    assert(['@napi-rs/canvas', '@polka/url', 'sirv', 'guid-typescript', 'onnxruntime-common', 'onnxruntime-web'].includes(parent)
      && overview.includes(parent), 'Review the missing notice for ' + name)
  }
  for (const file of files) {
    const source = read(path + '/' + file)
    const body = clean(name === 'vite' ? source.split('# Licenses of bundled dependencies')[0] ?? source : source)
    if (overview.includes(normalize(body))) continue
    const group = extra.get(body) ?? []
    group.push(name + ' ' + version + ' (' + file + ')')
    extra.set(body, group)
  }
}

const sections = Array.from(extra, ([body, names]) => names.join('\n') + '\n\n' + body)
checkFile(noticePath + 'Package-notices.txt', [
  'Additional package notices for ResearchPal',
  'See docs/THIRD_PARTY.md for the other license texts. Identical notices are grouped.',
  ...sections,
].join('\n\n') + '\n')

const pdf = ['cmaps', 'iccs', 'standard_fonts', 'wasm'].flatMap(dir => {
  const root = 'node_modules/pdfjs-dist/' + dir
  return readdirSync(root).filter(file => file.startsWith('LICENSE')).sort().map(file =>
    'pdfjs-dist/' + dir + '/' + file + '\n\n' + clean(read(root + '/' + file)))
})
checkFile(noticePath + 'PDFjs-Notices.txt', pdf.join('\n\n') + '\n')

const ort = noticePath + 'ONNX-ThirdPartyNotices.txt'
assert.equal(hash(ort), '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3', 'Check ONNX Runtime notices against upstream v1.31.1')
assert.equal(packages['node_modules/onnxruntime-web']?.version, '1.31.1', 'Review the new ONNX Runtime distribution')
assert.equal(packages['node_modules/onnxruntime-common']?.version, '1.31.1')
assert.equal(hash('public/ocr/LICENSE'), '0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594', 'Check OpenThai license')
assert.equal(manifest.license, packages['']?.license)
assert.equal(hash('LICENSE'), 'ffcca38841adb694b6f380647e15f17c446a4d1656fed51a1e2041d064c94cc8', 'Review the ResearchPal license and acceptance version')

const dev = dependencies.filter(d => d.dev).length
const title = [
  '# ResearchPal dependency inventory',
  'Generated from package-lock.json by scripts/licenses.ts. Run `npm run licenses:check` to verify this inventory and the installed manifests offline. Run `npm run licenses:check -- --registry` to verify all public package names, versions, licenses and integrity values against npm.',
  dependencies.length + ' locked entries, including ' + direct.size + ' direct dependencies. ' + dev + ' are flagged as development dependencies and ' + (dependencies.length - dev) + ' are outside that group. Optional binaries for different platforms have separate entries. The lockfile also includes type declarations. Installation does not mean a file is bundled.',
  'Read the [distribution notes and exceptions](THIRD_PARTY.md) for component-specific terms, including PDF.js assets, OCR models, ONNX Runtime and font licenses. The license column records npm metadata only.',
  'Lockfile SHA-256 (LF line endings) `' + hash('package-lock.json') + '`',
].join('\n\n')
const rows = dependencies.map(pkg => {
  const relation = direct.has(pkg.name) ? 'Direct' : 'Transitive'
  const role = pkg.dev ? 'Development' : 'Production tree'
  const url = 'https://www.npmjs.com/package/' + pkg.name + '/v/' + pkg.version
  return '| [' + pkg.name + '](' + url + ') | ' + pkg.version + ' | ' + pkg.license + ' | ' + relation + ' | ' +
    role + (pkg.optional ? ' (optional)' : '') + ' |'
})
checkFile('docs/DEPENDENCIES.md', [title, '', '| Package | Version | Declared license | Relation | Lockfile group |',
  '| --- | --- | --- | --- | --- |', ...rows, ''].join('\n'))
console.log(dependencies.length, 'locked packages,', installed, 'installed manifests,', pdf.length, 'PDF.js asset notices verified.')

if (process.argv.includes('--registry')) {
  const queue = [...dependencies]
  async function verify() {
    while (queue.length) {
      const pkg = queue.shift()!
      const response = await fetch('https://registry.npmjs.org/' + encodeURIComponent(pkg.name) + '/' + encodeURIComponent(pkg.version), {
        signal: AbortSignal.timeout(15000), redirect: 'error',
      })
      assert(response.ok, pkg.name + ' returned ' + response.status)
      const meta = await response.json() as Package & { dist: { integrity: string } }
      assert.equal(meta.name, pkg.name)
      assert.equal(meta.version, pkg.version)
      assert.equal(meta.license, pkg.license, pkg.name)
      assert.equal(meta.dist.integrity, pkg.integrity, pkg.name)
    }
  }
  await Promise.all(Array.from({ length: 4 }, verify))
  console.log('All locked entries matched the npm registry.')
}
