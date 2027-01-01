import { androidSpeech, type LocalVoice } from '../tablet/speech.ts'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { OcrPages } from '../ocr/model.ts'
import type { Note, Passage } from './annotations.ts'
import type { Paper } from './pdf.ts'
import { macSpeech, preferredVoice } from './macSpeech.ts'
import { pageLines } from './readingLines.ts'
import { narrationLines, speechLanguage, speechParts, speechText, type SpeechPart } from './speech.ts'

type Lines = Awaited<ReturnType<typeof pageLines>>
export type SpokenLine = Lines[number]
type Scope = 'paper' | 'page' | 'highlight' | 'answer' | 'selection' | 'line'
type Track = { page: number, parts: SpeechPart[], lines: Lines, index: number, preview?: boolean }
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
  const [mac, setMac] = useState(macSpeech)
  const [voices, setVoices] = useState<LocalVoice[]>()
  useEffect(() => {
    if (mac) {
      let current = true
      void mac.voices().then(result => {
        if (!current) return
        const local = result.voices.filter(v => v.localService === true)
        if (local.length) setVoices(local)
        else setMac(undefined)
      }).catch(() => { if (current) setMac(undefined) })
      return () => { current = false }
    }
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
  }, [mac])
  return { mac, loadingVoices: !voices, voices: voices ?? [] }
}

export interface SpeechOptions {
  playAnswer?: boolean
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
  const [scope, setScope] = useState<Scope>(options.playAnswer ? 'answer' : selection ? 'selection' : line ? 'line' : 'paper')
  const { mac, loadingVoices, voices } = useLocalVoices()
  const [settings, setSettings] = useState(preferences)
  const selected = voices.find(v => v.voiceURI === settings.voice)
  const [track, setTrack] = useState<Track>()
  const [loading, setLoading] = useState<number>()
  const [paused, setPaused] = useState(false)
  const [word, setWord] = useState<{ start: number, end: number }>()
  const [message, setMessage] = useState('')
  const request = useRef(0)
  const active = useRef<SpeechSynthesisUtterance | null>(null)
  const part = track?.parts[track.index]
  const voice = selected ?? preferredVoice(voices, speechLanguage(part?.text ?? ''))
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
      let lines = await pageLines(paper.pdf, page, ocr.get(page))
      if (request.current !== id) return
      if (mac && scope === 'paper' && lines.length) {
        const neighbor = page === paper.pdf.numPages ? page - 1 : page + 1
        const adjacent = neighbor > 0 ? await pageLines(paper.pdf, neighbor, ocr.get(neighbor)).catch(() => []) : []
        if (request.current !== id) return
        lines = narrationLines(lines, adjacent)
      }
      const parts = speechParts(lines, mac ? 'mac' : undefined)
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
    if (track.preview) return stop()
    const index = track.index + delta
    if (index >= 0 && index < track.parts.length) setTrack({ ...track, index })
    else if (scope === 'paper' && track.page + delta > 0 && track.page + delta <= paper.pdf.numPages) {
      void load(track.page + delta, delta < 0)
    } else stop('Finished reading.')
  }

  const ended = useEffectEvent(() => step(1))
  const chooseVoice = useEffectEvent((text: string) => {
    const language = speechLanguage(text)
    const local = selected ?? preferredVoice(voices, language)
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
    const follow = (offset: number, length?: number) => {
      if (length && offset >= 0 && offset + length <= part.text.length) setWord({ start: offset, end: offset + length })
      const line = part.lines.findLast(line => line.at <= offset)
      if (line) mark(track.lines[line.index])
    }
    if (mac || androidSpeech) {
      const voice = chooseVoice(part.text)
      if (!voice || paused) return () => mark()
      let current = true
      const options = { voiceURI: voice.voiceURI, rate: settings.rate, text: part.text }
      const playback = mac ? mac.speak(options, follow) : androidSpeech!.speak(options)
      void playback.then(() => {
        if (current) ended()
      }).catch(() => { if (current) stop('Could not play this local voice.') })
      return () => {
        current = false
        setWord(undefined)
        mark()
        void (mac ? mac.control('cancel') : androidSpeech!.cancel()).catch(() => {})
      }
    }
    const item = new SpeechSynthesisUtterance(part.text)
    item.onboundary = event => {
      if (active.current !== item) return
      follow(event.charIndex)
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
  }, [track, part, settings, mark, mac, androidSpeech && paused])

  function toggle(page: number) {
    if (!track) {
      if (scope === 'page' || scope === 'paper') return void load(page)
      if (!clip?.text) return
      const parts = speechText(clip.text, mac ? 'mac' : undefined)
      if (!parts.length) return stop('This selection has no readable text.')
      setMessage('')
      if (scope !== 'line') goTo(clip.page, clip.fraction)
      setTrack({ page: clip.page, parts, lines: [], index: 0 })
      return
    }
    if (mac) {
      if (mac.active) {
        void mac.control(paused ? 'resume' : 'pause').catch(() => stop('Could not control this voice. Try playing again.'))
      } else if (paused) setTrack({ ...track })
      setPaused(!paused)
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

  function preview(page: number) {
    if (!mac || !voice) return
    if (track?.preview) return stop()
    const lang = voice.lang.slice(0, 2)
    const text = lang === 'th' ? 'ลองฟังเสียงนี้ แล้วเลือกความเร็วที่คุณชอบ'
      : lang === 'en' ? 'Here’s how I sound when I read a passage at this speed.' : voice.name
    setMessage('')
    setTrack({ page, parts: [{ text, lines: [] }], lines: [], index: 0, preview: true })
  }

  return {
    mac: !!mac, voice, preview, word,
    voices, loadingVoices, settings: { ...settings, voice: selected?.voiceURI ?? '' }, configure,
    track, part, paused, loading, message, toggle, step, stop, scope,
    changeScope(next: Scope) { stop(); setScope(next) },
    canBack: !!track && !track.preview && (track.index > 0 || scope === 'paper' && track.page > 1),
    canNext: !!track && !track.preview && (track.index + 1 < track.parts.length || scope === 'paper' && track.page < paper.pdf.numPages),
  }
}
