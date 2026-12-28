import { ChevronDown, ChevronLeft, ChevronRight, LoaderCircle, Pause, Play, Square, X } from 'lucide-react'
import type { ReactNode } from 'react'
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

export function ReadAloud(props: SpeechOptions & { page: number, close: () => void }) {
  const { page, note, close } = props
  const audio = useSpeech(props)
  const { track, paused, loading, part, settings, voices, configure, message } = audio
  const playing = track && !paused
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
        <strong>{track ? 'Page ' + track.page + ' · ' + (track.index + 1) + ' of ' + track.parts.length
          : loading ? 'Opening page ' + loading : 'Read aloud'}</strong>
        <p title={part?.text}>{part?.text || 'Local voices · No API key'}</p>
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
          {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}
        </Choice>
        <Choice label="Reading speed" value={settings.rate} change={value => configure({ ...settings, rate: Number(value) })}>
          {speeds.map(rate => <option key={rate} value={rate}>{rate}×</option>)}
        </Choice>
      </div>
      <IconButton label="Close read aloud" onClick={close}><X/></IconButton>
    </div>
    {(!voices.length || message) && <p role="status" className="speech-info">
      {audio.loadingVoices ? 'Finding on-device voices…' : voices.length ? message : 'No local voices available. Install a voice in your device’s speech settings and reopen Read aloud.'}
    </p>}
  </section>
}
