import { useState, type ReactNode } from 'react'
import { ArrowRight, BookOpen, ExternalLink, GraduationCap, ShieldCheck, Sparkles } from 'lucide-react'
import { Brand } from '../components/Header.tsx'
import { acceptTerms, readAcceptance, type LegalLanguage } from './acceptance.ts'
import { LanguageChoice, LegalContext, LegalDialog, LegalLanguageContext, useLegal } from './LegalDialog.tsx'
import { commercialUrl, text, type LegalPage } from './copy.ts'
import './legal.css'

export function FirstUse({ children }: { children: ReactNode }) {
  const [record, setRecord] = useState(readAcceptance)
  const [language, setLanguage] = useState<LegalLanguage>(() => record?.language ?? (navigator.language.startsWith('th') ? 'th' : 'en'))
  const [section, showDocument] = useState<LegalPage>()
  const [temporary, setTemporary] = useState(false)
  const t = text[language]

  function agree() {
    const result = acceptTerms(language)
    setTemporary(!result.saved)
    setRecord(result.record)
  }

  return <LegalContext.Provider value={showDocument}>
    {record ? <LegalLanguageContext.Provider value={language}>{children}</LegalLanguageContext.Provider>
      : <Welcome language={language} change={setLanguage} agree={agree}/>}
    {temporary && <div lang={language} role="status" className="temporary-acceptance">
      {t.temporary}
      <button onClick={() => setTemporary(false)}>{t.dismiss}</button>
    </div>}
    {section && <LegalDialog language={language} change={setLanguage} record={record} initial={section}
      close={() => showDocument(undefined)}/>}
  </LegalContext.Provider>
}

interface WelcomeProps {
  language: LegalLanguage
  change: (language: LegalLanguage) => void
  agree: () => void
}

function Welcome({ language, change, agree }: WelcomeProps) {
  const [declined, setDeclined] = useState(false)
  const [checked, setChecked] = useState(false)
  const showDocument = useLegal()
  const t = text[language]
  return <main className="first-use" lang={language}
    onDragOver={event => event.preventDefault()} onDrop={event => event.preventDefault()}>
    <div className="welcome">
      <div className="welcome-header">
        <Brand/>
        <LanguageChoice language={language} change={change}/>
      </div>
      <div className="welcome-cover" aria-hidden="true">
        <div className="welcome-art"/>
      </div>
      {declined ? <section className="welcome-body declined">
        <BookOpen size={36}/>
        <h1 tabIndex={-1} ref={el => { el?.focus() }}>{t.declined}</h1>
        <p>{t.declinedInfo}</p>
        <button className="button primary" onClick={() => setDeclined(false)}>{t.review}</button>
      </section> : <section className="welcome-body">
        <h1>{t.title}</h1>
        <p className="welcome-intro">{t.intro}</p>
        <ul className="welcome-list">
          <li><GraduationCap/><div><h2>{t.free}</h2>
            <p>{t.freeInfo} <a href={commercialUrl} target="_blank" rel="noopener noreferrer">
              {t.commercial} <ExternalLink size={13}/></a></p></div></li>
          <li><ShieldCheck/><div><h2>{t.local}</h2><p>{t.localInfo}</p></div></li>
          <li><Sparkles/><div><h2>{t.ai}</h2><p>{t.aiInfo}</p></div></li>
        </ul>
        <nav aria-label={t.documents} className="welcome-links">
          {(['terms', 'privacy', 'license'] as const).map(key =>
            <button key={key} onClick={() => showDocument(key)}>{t.sections[key]}</button>)}
        </nav>
        <label className="agree-line">
          <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)}/>
          {t.agree}
        </label>
        <div className="welcome-actions">
          <button className="button secondary" onClick={() => { setChecked(false); setDeclined(true) }}>{t.decline}</button>
          <button className="button primary" disabled={!checked} onClick={agree}>{t.accept}<ArrowRight/></button>
        </div>
      </section>}
    </div>
  </main>
}
