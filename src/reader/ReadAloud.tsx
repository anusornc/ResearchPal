import { ChevronDown, ChevronLeft, ChevronRight, LoaderCircle, Pause, Play, Square, Volume2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { IconButton } from '../components/Controls.tsx'
import { speeds, useSpeech, type SpeechOptions } from './useSpeech.ts'

function Choice({ label, value, change, children }: {
  label: string, value: string | number, change: (value: string) => void, children: ReactNode
}) {
  return <div className="speech-choice">
    <select aria-label={label} title={label} value={value} onChange={e => change(e.target.value)}>{children}</select>
    <ChevronDown size={14}/>
  </div>
}

function Caption({ text, word }: { text: string, word?: { start: number, end: number } }) {
  const caption = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const box = caption.current!
    const current = box.querySelector('mark')
    if (!current) box.scrollTop = 0
    else if (current.offsetTop < box.scrollTop || current.offsetTop + current.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, current.offsetTop - 3)
    }
  }, [word])
  return <p className="speech-caption" ref={caption}>
    {word ? <>{text.slice(0, word.start)}<mark>{text.slice(word.start, word.end)}</mark>{text.slice(word.end)}</> : text}
  </p>
}

export function ReadAloud(props: SpeechOptions & { page: number, close: () => void }) {
  const { page, note, close } = props
  const audio = useSpeech(props)
  const { track, paused, loading, part, settings, voices, configure, message } = audio
  const playing = track && !paused
  const requested = useRef(props.playAnswer ? note?.id : undefined)
  useEffect(() => {
    if (!requested.current || audio.loadingVoices) return
    const start = requested.current === note?.id && audio.scope === 'answer' && voices.length
    requested.current = undefined
    if (start) audio.toggle(page)
  }, [audio.loadingVoices, note?.id, audio.scope])
  return <section className="speech-bar" aria-label="Read aloud controls">
    <div className="speech-player">
      <div className="speech-buttons">
        <IconButton label="Previous passage" disabled={!audio.canBack} onClick={() => audio.step(-1)}><ChevronLeft/></IconButton>
        <IconButton className="speech-play" label={playing ? 'Pause' : paused ? 'Resume reading' : 'Play'}
          disabled={!voices.length || !!loading} onClick={() => audio.toggle(page)}>
          {loading ? <LoaderCircle className="spin"/> : playing ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
        </IconButton>
        <IconButton label="Next passage" disabled={!audio.canNext} onClick={() => audio.step(1)}><ChevronRight/></IconButton>
        <IconButton label="Stop reading" disabled={!track && !loading} onClick={() => audio.stop()}><Square fill="currentColor"/></IconButton>
      </div>
      <div className="speech-position">
        <strong>{track?.preview ? 'Preview · ' + audio.voice?.name : track ? 'Page ' + track.page + ' · ' + (track.index + 1) + ' of ' + track.parts.length
          : loading ? 'Opening page ' + loading : 'Read aloud'}</strong>
        <p title={part?.text}>{audio.mac && audio.voice ? 'On this Mac · ' + audio.voice.name : part?.text || 'Local voices · No API key'}</p>
      </div>
      <div className="speech-settings">
        <Choice label="Read from" value={audio.scope} change={value => audio.changeScope(value as typeof audio.scope)}>
          <option value="paper">From page {track?.page ?? page}</option>
          <option value="page">This page only</option>
          {props.line && <option value="line">Current line</option>}
          {props.selection && <option value="selection">Selection</option>}
          {note && <option value="highlight">Highlight</option>}
          {note?.answer && <option value="answer">Explanation</option>}
        </Choice>
        <Choice label="Reading voice" value={settings.voice} change={voice => configure({ ...settings, voice })}>
          <option value="">Auto · EN / TH</option>
          {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}{v.quality && ' · ' + v.quality}</option>)}
        </Choice>
        <Choice label="Reading speed" value={settings.rate} change={value => configure({ ...settings, rate: Number(value) })}>
          {speeds.map(rate => <option key={rate} value={rate}>{rate}×</option>)}
        </Choice>
        {audio.mac && <IconButton label={track?.preview ? 'Stop voice preview' : 'Preview voice'}
          disabled={!audio.voice || !!loading || !!track && !track.preview} onClick={() => audio.preview(page)}>
          {track?.preview ? <Square/> : <Volume2/>}
        </IconButton>}
      </div>
      <IconButton label="Close read aloud" onClick={close}><X/></IconButton>
    </div>
    {audio.mac && part && <Caption text={part.text} word={audio.word}/>}
    {audio.mac && !message && !track && !loading && audio.voice?.quality === 'Standard' && <p className="speech-info">
      For a more natural voice, download an Enhanced or Premium voice in System Settings → Accessibility → Read &amp; Speak.
    </p>}
    {(!voices.length || message) && <p role="status" className="speech-info">
      {audio.loadingVoices ? 'Finding on-device voices…' : voices.length ? message : 'No local voices available. Install a voice in your device’s speech settings and reopen Read aloud.'}
    </p>}
  </section>
}
