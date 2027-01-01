// WebKit cannot clone a native file handle into IndexedDB. The Mac host keeps
// the bookmark and only ever gives this reader a random ID and a File input.
export interface MacFileLink { kind: 'mac-pdf', id: string }
export type PdfLink = FileSystemFileHandle | MacFileLink

interface MacFiles {
  postMessage(request: { action: 'remember', name: string, index: string }): Promise<string | null>
  postMessage(request: { action: 'clearSelection' }): Promise<boolean>
  postMessage(request: { action: 'open' | 'forget', id: string }): Promise<boolean>
}
type Host = Window & { webkit?: { messageHandlers?: { researchPalFiles?: MacFiles } } }

function bridge() {
  if (typeof window !== 'undefined') return (window as Host).webkit?.messageHandlers?.researchPalFiles
}

export function hasMacFiles() {
  return !!bridge()
}

export async function rememberMacFile(name: string, index = 0): Promise<MacFileLink | undefined> {
  const id = await bridge()?.postMessage({ action: 'remember', name, index: String(index) })
  if (id) return { kind: 'mac-pdf', id }
}

export function clearMacSelection() {
  return bridge()?.postMessage({ action: 'clearSelection' })
}

export async function forgetMacFile(link: PdfLink | undefined) {
  // Cleanup happens after the new link has committed. A missing old bookmark
  // must never make the caller roll back the new one.
  if (link?.kind === 'mac-pdf') await bridge()?.postMessage({ action: 'forget', id: link.id }).catch(() => {})
}

export async function readMacFile(link: MacFileLink, signal: AbortSignal): Promise<File | 'locate'> {
  const host = bridge()
  if (!host) return 'locate'
  signal.throwIfAborted()
  // AppKit initiates the click even during startup, when the document has no
  // recent user gesture. The native delegate supplies the URL without a panel.
  return new Promise(resolve => {
    const eventName = 'researchpal-file-' + link.id
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pdf,application/pdf'
    const cancel = () => finish()
    function pick(event: Event) {
      event.preventDefault()
      input.click()
    }
    function finish(file?: File) {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      window.removeEventListener(eventName, pick)
      input.onchange = input.oncancel = null
      resolve(file ?? 'locate')
    }
    const timer = window.setTimeout(cancel, 10000)
    input.onchange = () => finish(input.files?.[0])
    input.oncancel = cancel
    signal.addEventListener('abort', cancel, { once: true })
    window.addEventListener(eventName, pick, { once: true })
    void host.postMessage({ action: 'open', id: link.id }).then(handled => {
      if (!handled) cancel()
    }, cancel)
  })
}
