import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Eye, EyeOff, KeyRound, LockKeyhole, Settings2, X } from 'lucide-react'
import { languages, modelId, providerIds, providers, validKey, type Provider, type Settings } from '../shared/contracts.ts'
import { IconButton, Switch } from './Controls.tsx'

interface SettingsProps {
  initial: Settings
  pending: boolean
  close: () => void
  save: (s: Settings) => void
}

export function SettingsDialog({ initial, pending, close, save }: SettingsProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [settings, setSettings] = useState(initial)
  const [revealed, setRevealed] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])

  const setProvider = (provider: Provider) => {
    setSettings(prev => ({
      ...prev, provider, model: providers[provider].model,
      key: provider === initial.provider ? initial.key : '',
    }))
    setError('')
    setRevealed(false)
  }

  function commit() {
    const model = modelId.safeParse(settings.model)
    const key = validKey.safeParse(settings.key)
    if (!model.success) { setError('Enter a valid model ID for the selected provider.'); return }
    if (!key.success) { setError('Enter an API key without spaces or line breaks.'); return }
    save({ ...settings, model: model.data, key: key.data })
  }

  return <dialog ref={dialog} className="settings-dialog" aria-labelledby="settings-title" onCancel={close}
    onClick={e => { if (e.target === dialog.current) close() }}>
    <form onSubmit={e => { e.preventDefault(); commit() }}>
      <div className="dialog-heading">
        <div className="dialog-icon"><Settings2 size={20}/></div>
        <h2 id="settings-title">AI settings</h2>
        <IconButton label="Close settings" onClick={close}><X size={19}/></IconButton>
      </div>
      <div className="dialog-fields">
        <label className="field">AI provider
          <select value={settings.provider} onChange={e => setProvider(e.target.value as Provider)}>
            {providerIds.map(id => <option value={id} key={id}>{providers[id].name}</option>)}
          </select>
        </label>
        <div className="field">
          <div className="key-label">
            <label htmlFor="key">API key</label>
            <a href={providers[settings.provider].keys} target="_blank" rel="noopener noreferrer">Get API key <ExternalLink size={12}/></a>
          </div>
          <div className="password-field">
            <KeyRound size={16}/>
            <input id="key" autoComplete="off" spellCheck={false} autoCapitalize="off" type={revealed ? 'text' : 'password'}
              value={settings.key} placeholder={'Enter your ' + providers[settings.provider].name + ' key'}
              onChange={e => setSettings({ ...settings, key: e.target.value })} />
            <IconButton label={revealed ? 'Hide API key' : 'Show API key'} onClick={() => setRevealed(!revealed)}>{revealed ? <EyeOff size={16}/> : <Eye size={16}/>}</IconButton>
          </div>
          <small>Kept in this tab until you reload or close it.</small>
        </div>
        <label className="field">Model ID
          <input value={settings.model} spellCheck={false} placeholder={providers[settings.provider].model} onChange={e => setSettings({ ...settings, model: e.target.value })}/>
        </label>
        <label className="field">Explanation language
          <select value={settings.language} onChange={e => setSettings({ ...settings, language: e.target.value as Settings['language'] })}>
            {languages.map(l => <option key={l}>{l}</option>)}
          </select>
        </label>
        <div className="auto-field">
          <div><strong>Auto-explain</strong><small>Explain each new highlight automatically.</small></div>
          <Switch label="Auto-explain" checked={settings.auto} onChange={auto => setSettings({ ...settings, auto })}/>
        </div>
        <div className="privacy"><LockKeyhole size={16}/><p>Only the selected passage and any question go through this local server to your provider. Notes stay in this browser. Provider charges may apply.</p></div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      <footer>
        {initial.key && <button type="button" className="text-button danger" onClick={() => save({ ...initial, key: '' })}>Forget key</button>}
        <button type="button" className="button secondary" onClick={close}>Cancel</button>
        <button type="submit" className="button primary">{pending ? 'Save & explain' : 'Save settings'}</button>
      </footer>
    </form>
  </dialog>
}
