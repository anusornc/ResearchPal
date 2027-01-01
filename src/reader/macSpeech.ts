import type { LocalSpeech, LocalVoice } from '../tablet/speech.ts'

type SpeechRequest = Parameters<LocalSpeech['speak']>[0]
interface Bridge {
  postMessage(message: { action: 'voices' }): Promise<{ voices: LocalVoice[] }>
  postMessage(message: { action: 'speak', id: number } & SpeechRequest): Promise<void>
  postMessage(message: { action: 'pause' | 'resume' | 'cancel', id: number }): Promise<void>
}
type Host = Window & { webkit?: { messageHandlers?: { researchPalSpeech?: Bridge } } }

let serial = 0
// The Mac host replies when an utterance ends. Match word events to that
// utterance even if the reader has skipped ahead or opened a different paper.
export function macSpeech() {
  const bridge = (window as Host).webkit?.messageHandlers?.researchPalSpeech
  if (!bridge) return
  let current: number | undefined
  return {
    voices: () => bridge.postMessage({ action: 'voices' }),
    async speak(options: SpeechRequest, follow: (offset: number, length: number) => void) {
      const id = ++serial
      current = id
      function boundary(event: Event) {
        const detail = (event as CustomEvent).detail
        if (current === id && detail?.id === id) follow(detail.offset, detail.length)
      }
      window.addEventListener('researchpal-speech-boundary', boundary)
      try { await bridge.postMessage({ action: 'speak', id, ...options }) }
      finally {
        if (current === id) current = undefined
        window.removeEventListener('researchpal-speech-boundary', boundary)
      }
    },
    get active() { return current !== undefined },
    async control(action: 'pause' | 'resume' | 'cancel') {
      const id = current
      if (id === undefined) return
      if (action === 'cancel') current = undefined
      await bridge.postMessage({ action, id })
    },
  }
}

function voiceScore(voice: LocalVoice) {
  const quality = voice.quality === 'Premium' ? 20 : voice.quality === 'Enhanced' ? 10 : 0
  return quality + (voice.default ? 3 : voice.name === 'Samantha' ? 2 : voice.lang === 'en-US' ? 1 : 0)
}

export function preferredVoice(voices: LocalVoice[], language: string) {
  return voices.filter(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === language)
    .sort((a, b) => voiceScore(b) - voiceScore(a))[0]
}
