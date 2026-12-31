import { androidSpeech, type LocalVoice } from '../tablet/speech.ts'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { OcrPages } from '../ocr/model.ts'
import type { Note, Passage } from './annotations.ts'
import type { Paper } from './pdf.ts'
import { pageLines } from './readingLines.ts'
import { speechLanguage, speechParts, speechText, type SpeechPart } from './speech.ts'

type Lines = Awaited<ReturnType<typeof pageLines>>
export type SpokenLine = Lines[number]
type Scope = 'paper' | 'page' | 'highlight' | 'answer' | 'selection' | 'line'
type Track = { page: number, parts: SpeechPart[], lines: Lines, index: number }
export const speeds = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
const key = 'researchpal:v1:speech'

function preferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (speeds.includes(saved?.rate) && typeof saved?.voice === 'string') {
      return { rate: Number(saved.rate), voice: String(saved.voice) }
    }
  } catch { /* Reading still works when storage is disabled. */ }
  return { rate: 1, voice: '' }
}

function useLocalVoices() {
  const [voices, setVoices] = useState<LocalVoice[]>()
  useEffect(() => {
    if (androidSpeech) {
      void androidSpeech.voices().then(({ voices }) => setVoices(voices.filter(v => v.localService))).catch(() => setVoices([]))
      return
    }
    const engine = window.speechSynthesis
    if (!engine || !window.SpeechSynthesisUtterance) { setVoices([]); return }
    function refresh(initial = false) {
      try {
        const installed = engine.getVoices()
        // Some engines return an empty list until their first voiceschanged event.
        if (initial && !installed.length) return
        setVoices(installed.filter(v => v.localService === true).sort((a, b) => a.name.localeCompare(b.name)))
      } catch { setVoices([]) }
    }
    const changed = () => refresh()
    engine.addEventListener('voiceschanged', changed)
    const timer = window.setTimeout(changed, 1800)
    refresh(true)
    return () => {
      clearTimeout(timer)
      engine.removeEventListener('voiceschanged', changed)
    }
  }, [])
  return { loadingVoices: !voices, voices: voices ?? [] }
}

export interface SpeechOptions {
  paper: Paper
  ocr: OcrPages
  mark: (line?: SpokenLine) => void
  goTo: (page: number, fraction?: number) => void
  note?: Note
  selection?: Passage
  line?: SpokenLine
}

function excerpt(scope: Scope, { line, selection, note }: SpeechOptions) {
  if (scope === 'line' && line) return { page: line.page, text: line.text, fraction: line.fraction }
  const source = scope === 'selection' ? selection : note
  if (source && (scope === 'selection' || scope === 'highlight' || scope === 'answer')) {
    return { page: source.page, text: scope === 'answer' ? note?.answer : source.text, fraction: source.rects[0]?.y }
  }
}

export function useSpeech(options: SpeechOptions) {
  const { paper, ocr, mark, goTo, selection, line } = options
  const [scope, setScope] = useState<Scope>(selection ? 'selection' : line ? 'line' : 'paper')
  const { loadingVoices, voices } = useLocalVoices()
  const [settings, setSettings] = useState(preferences)
  const selected = voices.find(v => v.voiceURI === settings.voice)
  const [track, setTrack] = useState<Track>()
  const [loading, setLoading] = useState<number>()
  const [paused, setPaused] = useState(false)
  const [message, setMessage] = useState('')
  const request = useRef(0)
  const active = useRef<SpeechSynthesisUtterance | null>(null)
  const part = track?.parts[track.index]
  const clip = excerpt(scope, options)
  useEffect(() => {
    if (scope === 'paper' || scope === 'page') return
    stop()
    if (!clip?.text) setScope('paper')
  }, [clip?.page, clip?.fraction, clip?.text, scope])

  function configure(next: typeof settings) {
    setSettings(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Session only. */ }
  }

  function stop(info = '') {
    request.current++
    setLoading(undefined)
    setPaused(false)
    setTrack(undefined)
    setMessage(info)
  }

  async function load(page: number, last = false) {
    const id = ++request.current
    setMessage('')
    setLoading(page)
    setTrack(undefined)
    try {
      const lines = await pageLines(paper.pdf, page, ocr.get(page))
      if (request.current !== id) return
      const parts = speechParts(lines)
      if (!parts.length) {
        goTo(page)
        return stop('Page ' + page + ' has no readable text. Use OCR to recognize it.')
      }
      setLoading(undefined)
      setTrack({ page, parts, lines, index: last ? parts.length - 1 : 0 })
    } catch {
      if (request.current === id) stop('Could not read page ' + page + '. Try another page.')
    }
  }

  function step(delta: number) {
    if (!track) return
    const index = track.index + delta
    if (index >= 0 && index < track.parts.length) setTrack({ ...track, index })
    else if (scope === 'paper' && track.page + delta > 0 && track.page + delta <= paper.pdf.numPages) {
      void load(track.page + delta, delta < 0)
    } else stop('Finished reading.')
  }

  const ended = useEffectEvent(() => step(1))
  const chooseVoice = useEffectEvent((text: string) => {
    const language = speechLanguage(text)
    const matches = voices.filter(v => v.lang.toLowerCase().split(/[-_]/)[0] === language)
    const local = selected ?? matches.find(v => v.default) ?? matches.find(v => v.name === 'Samantha') ?? matches[0]
    if (!local?.localService) {
      stop('Choose an installed ' + (language === 'th' ? 'Thai' : 'English') + ' voice to read this passage.')
      return
    }
    return local
  })

  const speak = useEffectEvent((item: SpeechSynthesisUtterance) => {
    if (paused) return
    const local = chooseVoice(item.text)
    if (!local) return
    item.voice = local as SpeechSynthesisVoice
    item.lang = local.lang
    item.rate = settings.rate
    active.current = item
    const engine = window.speechSynthesis
    if (engine.paused) engine.resume()
    engine.speak(item)
  })

  useEffect(() => {
    window.addEventListener('pagehide', leave)
    function leave() { stop() }
    return () => { window.removeEventListener('pagehide', leave); request.current++ }
  }, [])

  useEffect(() => {
    if (!track || !part) return
    if (part.lines.length) mark(track.lines[part.lines[0]!.index])
    const native = androidSpeech
    if (native) {
      const voice = chooseVoice(part.text)
      if (!voice || paused) return () => mark()
      let current = true
      void native.speak({ voiceURI: voice.voiceURI, rate: settings.rate, text: part.text }).then(() => {
        if (current) ended()
      }).catch(() => { if (current) stop('Could not play this local voice.') })
      return () => {
        current = false
        mark()
        void native.cancel().catch(() => {})
      }
    }
    const item = new SpeechSynthesisUtterance(part.text)
    item.onboundary = event => {
      if (active.current !== item) return
      const line = part.lines.findLast(line => line.at <= event.charIndex)
      if (line) mark(track.lines[line.index])
    }
    item.onend = () => {
      if (active.current !== item) return
      active.current = null
      ended()
    }
    item.onerror = () => {
      if (active.current !== item) return
      active.current = null
      stop('Could not play this voice. Choose another local voice and try again.')
    }
    try { speak(item) } catch { stop('Could not start speech. Try another local voice.') }
    return () => {
      mark()
      if (active.current !== item) return
      active.current = null
      window.speechSynthesis.cancel()
    }
  }, [track, part, settings, mark, androidSpeech && paused])

  function toggle(page: number) {
    if (!track) {
      if (scope === 'page' || scope === 'paper') return void load(page)
      if (!clip?.text) return
      const parts = speechText(clip.text)
      if (!parts.length) return stop('This selection has no readable text.')
      setMessage('')
      if (scope !== 'line') goTo(clip.page, clip.fraction)
      setTrack({ page: clip.page, parts, lines: [], index: 0 })
      return
    }
    if (androidSpeech) {
      // Android TTS can stop and replay a short phrase, but cannot pause mid-word.
      setPaused(!paused)
      return
    }
    if (paused) {
      if (active.current) window.speechSynthesis.resume()
      else setTrack({ ...track })
    } else window.speechSynthesis.pause()
    setPaused(!paused)
  }

  return {
    voices, loadingVoices, settings: { ...settings, voice: selected?.voiceURI ?? '' }, configure,
    track, part, paused, loading, message, toggle, step, stop, scope,
    changeScope(next: Scope) { stop(); setScope(next) },
    canBack: !!track && (track.index > 0 || scope === 'paper' && track.page > 1),
    canNext: !!track && (track.index + 1 < track.parts.length || scope === 'paper' && track.page < paper.pdf.numPages),
  }
}
