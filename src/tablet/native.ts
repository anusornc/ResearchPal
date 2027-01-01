import { randomId } from '../reader/identifiers.ts'
import { installSpeech, type LocalSpeech } from './speech.ts'
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { explain, skim, ProviderError, type Transport } from '../../server/providers.ts'
import { requestSchema, skimRequestSchema, validKey } from '../shared/contracts.ts'

// Keep fetch untouched for PDFs, workers and OCR. Only the shared provider
// adapters can supply an endpoint, headers and a JSON payload to this transport.
const nativePost: Transport = async (url, init) => {
  const signal = init.signal
  signal?.throwIfAborted()
  const response = await CapacitorHttp.request({
    url, method: 'POST', disableRedirects: true, connectTimeout: 15000, readTimeout: 45000,
    headers: { ...init.headers as Record<string, string>, 'Cache-Control': 'no-store' },
    data: JSON.parse(String(init.body)), responseType: 'json',
  })
  signal?.throwIfAborted()
  if (response.status !== 200) return new Response(null, { status: response.status })
  return Response.json(response.data)
}

export function explainOnDevice(body: unknown, key: string, signal: AbortSignal) {
  return requestOnDevice('explain', body, key, signal)
}

export function skimOnDevice(body: unknown, key: string, signal: AbortSignal) {
  return requestOnDevice('skim', body, key, signal)
}

async function requestOnDevice(action: 'explain' | 'skim', body: unknown, key: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const request = (action === 'skim' ? skimRequestSchema : requestSchema).safeParse(body)
  if (!request.success || !validKey.safeParse(key).success) {
    return Response.json({ error: 'Check the selected text and AI settings.' }, { status: 400 })
  }
  try {
    const result = 'sentences' in request.data ? await skim(request.data, key, nativePost, signal)
      : { answer: await explain(request.data, key, nativePost, signal) }
    return Response.json(result)
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ProviderError) return Response.json({ error: error.message }, { status: error.status })
    return Response.json({ error: 'Unable to reach the provider.' }, { status: 502 })
  }
}

const directory = Directory.Cache
const chunkSize = 384 * 1024

function base64(bytes: Uint8Array) {
  let value = ''
  for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(value)
}

// Share targets can still be reading after the Android chooser closes.
// Keep a separate directory per export and expire it on the next cold start.
export async function clearExports() {
  await Filesystem.rmdir({ path: 'exports', directory, recursive: true }).catch(() => {})
}

export async function shareExport(blob: Blob, name: string) {
  const leaf = name.split(/[/\\]/).pop()?.replace(/[^\p{L}\p{M}\p{N}._ ()-]/gu, '_').replace(/^\.+/, '')
  const file = leaf || 'ResearchPal.txt'
  const folder = 'exports/' + randomId()
  const path = folder + '/' + file
  const part = async (start: number) => base64(new Uint8Array(await blob.slice(start, start + chunkSize).arrayBuffer()))
  try {
    const { uri } = await Filesystem.writeFile({ directory, path, recursive: true, data: await part(0) })
    for (let start = chunkSize; start < blob.size; start += chunkSize) {
      await Filesystem.appendFile({ directory, path, data: await part(start) })
    }
    await Share.share({ files: [uri], title: file, dialogTitle: 'Save or share' })
  } catch (error) {
    await Filesystem.rmdir({ path: folder, directory, recursive: true }).catch(() => {})
    if (!(error instanceof Error && error.message === 'Share canceled')) throw error
  }
}

export function exportFailure() {
  window.alert('Unable to share the file. Check available device storage and try again.')
}

export function setupTablet() {
  if (Capacitor.getPlatform() === 'android') installSpeech(registerPlugin<LocalSpeech>('LocalSpeech'))
  void clearExports()
  // The legal dialog also links directly to bundled text files.
  document.addEventListener('click', event => {
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[download]')
    if (!link || !link.getAttribute('href')?.startsWith('/')) return
    event.preventDefault()
    void fetch(link.href).then(async response => {
      if (!response.ok) throw new Error()
      await shareExport(await response.blob(), link.download || link.pathname.split('/').pop() || 'Notice.txt')
    }).catch(exportFailure)
  })
}
