// Keep the current source alive across a reload. For a linked PDF, the page
// checks the latest link and read permission again through the library.
let source: File | FileSystemFileHandle | undefined
self.addEventListener('connect', event => {
  const port = (event as MessageEvent).ports[0]!
  port.onmessage = ({ data }) => {
    if (data === 'read') port.postMessage(source instanceof File ? source : undefined)
    else source = data instanceof File || data?.kind === 'file' ? data : undefined
  }
})
