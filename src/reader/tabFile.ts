import { randomId } from './identifiers.ts'
// A history entry points to its own in-memory worker. Other reading tabs
// should not be able to change which paper this entry reopens.
interface TabPaper { hash: string, token?: string }
let active: SharedWorker | undefined

export function tabPaper(): TabPaper | undefined {
  const item = history.state?.researchpal
  if (typeof item?.hash === 'string') return item
}

function connect(token: string) {
  const options = { name: 'researchpal-' + token, extendedLifetime: true }
  return new SharedWorker(new URL('./tabFile.worker.ts', import.meta.url), { ...options, type: 'module' })
}

export function rememberTab(hash?: string, source?: File | FileSystemFileHandle) {
  active?.port.postMessage(null)
  active?.port.close()
  active = undefined
  const item: TabPaper | undefined = hash ? { hash } : undefined
  try {
    if (item && source && typeof SharedWorker !== 'undefined') {
      const token = randomId()
      active = connect(token)
      active.onerror = event => event.preventDefault()
      active.port.postMessage(source)
      item.token = token
    }
  } catch { /* A blocked worker must never prevent opening a PDF. */ }
  try {
    history.replaceState({ ...history.state, researchpal: item }, '')
  } catch { /* A fresh visit can still use the library. */ }
}

export async function recoverTabFile(token: string): Promise<File | undefined> {
  // Workers can be unavailable or evicted. Never leave the opening screen
  // waiting for one when the reader could just choose the original file.
  if (typeof SharedWorker === 'undefined') return
  const worker = connect(token)
  return new Promise(resolve => {
    function done(file?: File) {
      clearTimeout(timer)
      worker.port.close()
      resolve(file)
    }
    const timer = window.setTimeout(done, 1500)
    worker.onerror = event => { event.preventDefault(); done() }
    worker.port.onmessageerror = () => done()
    worker.port.onmessage = ({ data }) => done(data instanceof File ? data : undefined)
    worker.port.postMessage('read')
  })
}
