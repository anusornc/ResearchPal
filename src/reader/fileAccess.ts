import { hasMacFiles } from './macFiles.ts'

// These browser extensions are optional even when FileSystemFileHandle exists.
type Picker = (options: {
  id: string, multiple: false, types: { description: string, accept: Record<string, string[]> }[]
}) => Promise<FileSystemFileHandle[]>
type PickerWindow = Window & { showOpenFilePicker?: Picker }
type DropItem = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }
type ReadableHandle = FileSystemFileHandle & {
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>
  requestPermission?: (options: { mode: 'read' }) => Promise<PermissionState>
}

export interface SelectedPdf { file: File, handle?: FileSystemFileHandle }

export function canLinkPdf() {
  return hasMacFiles() || typeof (window as PickerWindow).showOpenFilePicker === 'function'
}

// Call directly from the click so the browser can present a native picker.
// A cancelled dialog must never be followed by a second, legacy file prompt.
export async function pickPdf(fallback: () => void): Promise<SelectedPdf | undefined> {
  const browser = window as PickerWindow
  if (hasMacFiles() || !browser.showOpenFilePicker) { fallback(); return }
  let handle: FileSystemFileHandle | undefined
  try {
    const files = await browser.showOpenFilePicker({
      id: 'researchpal-pdf', multiple: false,
      types: [{ description: 'PDF documents', accept: { 'application/pdf': ['.pdf'] } }],
    })
    handle = files[0]
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) fallback()
    return
  }
  if (handle) return { file: await handle.getFile(), handle }
}

export async function droppedPdf(transfer: DataTransfer): Promise<SelectedPdf | undefined> {
  // Read both values during the drop event, before its data store is cleared.
  const file = transfer.files[0]
  if (!file) return
  const item: DropItem | undefined = Array.from(transfer.items).find(item => item.kind === 'file')
  try {
    const handle = await item?.getAsFileSystemHandle?.()
    if (handle?.kind === 'file' && handle.name === file.name) {
      return { file, handle: handle as FileSystemFileHandle }
    }
  } catch { /* The dropped File can still be read without a persistent link. */ }
  return { file }
}

export type Recovery = 'permission' | 'locate'

// Startup can check existing access but only an explicit Resume click may ask
// for permission. Read-only access to this one file is sufficient.
export async function readLinkedFile(handle: ReadableHandle, interactive: boolean): Promise<File | Recovery | 'blocked'> {
  try {
    const options = { mode: 'read' } as const
    const permission = await handle.queryPermission?.(options)
    if (permission === 'denied') return 'blocked'
    if (permission === 'prompt') {
      if (!handle.requestPermission) return 'locate'
      if (!interactive || await handle.requestPermission(options) !== 'granted') return 'permission'
    }
    return await handle.getFile()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') return 'blocked'
    // A handle survives a move or deletion even when it can no longer be read.
    return 'locate'
  }
}
