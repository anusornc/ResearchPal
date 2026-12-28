import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, X } from 'lucide-react'
import { IconButton } from '../components/Controls.tsx'
import original from '../../LICENSE?raw'
import { termsVersion, type Acceptance, type LegalLanguage } from './acceptance.ts'
import { commercialUrl, text, type LegalPage } from './copy.ts'

export const LegalContext = createContext<(section: LegalPage) => void>(() => {})
export const LegalLanguageContext = createContext<LegalLanguage>('en')
export const useLegal = () => useContext(LegalContext)

interface LanguageProps {
  language: LegalLanguage
  change: (language: LegalLanguage) => void
}

export function LanguageChoice({ language, change }: LanguageProps) {
  return <div className="legal-language" role="group" aria-label={language === 'th' ? 'ภาษา' : 'Language'}>
    <button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => change('en')}>English</button>
    <button type="button" lang="th" aria-pressed={language === 'th'} onClick={() => change('th')}>ไทย</button>
  </div>
}

function LicenseText() {
  return <div lang="en" className="license-original">
    {original.replaceAll('\r\n', '\n').trim().split(/\n\n+/).map((block, i) => {
      if (block.startsWith('#')) return <h3 key={i}>{block.replace(/^#+ /, '')}</h3>
      const paragraph = block.replace(/\n/g, ' ').replace(/\[([^\]]+)\]\(#[^)]+\)/g, '$1')
        .replace(/\*\*\*?|\x60/g, '').replace(/^> /, '').replace(/^<([^>]+)>$/, '$1')
      return <p key={i}>{paragraph}</p>
    })}
  </div>
}

interface Props extends LanguageProps {
  initial: LegalPage
  record?: Acceptance
  close: () => void
}

export function LegalDialog({ initial, language, change, record, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [section, setSection] = useState(initial)
  const t = text[language]
  useEffect(() => { dialog.current?.showModal() }, [])
  const files = [
    [t.ownNotice, '/NOTICE'],
    [t.credits, '/docs/THIRD_PARTY.md'],
    [t.inventory, '/docs/DEPENDENCIES.md'],
    [t.packages, '/docs/licenses/Package-notices.txt'],
    [t.pdf, '/docs/licenses/PDFjs-Notices.txt'],
    [t.models, '/ocr/LICENSE'],
    [t.attribution, '/ocr/NOTICE'],
    [t.runtime, '/docs/licenses/ONNX-ThirdPartyNotices.txt'],
  ] as const
  return <dialog className="legal-dialog" lang={language} ref={dialog} onClose={close}
    aria-labelledby="legal-title" onClick={e => { if (e.target === dialog.current) dialog.current.close() }}>
    <div className="legal-panel">
      <header>
        <h2 id="legal-title">{t.documents}</h2>
        <LanguageChoice language={language} change={change}/>
        <IconButton label={t.close} onClick={() => dialog.current?.close()}><X/></IconButton>
      </header>
      <nav aria-label={t.documents}>
        {(Object.keys(t.sections) as LegalPage[]).map(key =>
          <button key={key} aria-pressed={section === key} onClick={() => setSection(key)}>{t.sections[key]}</button>)}
      </nav>
      <article tabIndex={0} key={section + language} aria-label={t.sections[section]}>
        {section === 'terms' && <p className="legal-version">{t.sections.terms} · v{termsVersion}
          {record && <> · {t.accepted} <time dateTime={record.acceptedAt}>
            {new Date(record.acceptedAt).toLocaleDateString(language === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium' })}
          </time></>}
        </p>}
        {(section === 'terms' || section === 'privacy') && <>
          {t[section].map(([title, description]) => <section key={title}><h3>{title}</h3><p>{description}</p></section>)}
          <p className="legal-contact">
            <a href={section === 'terms' ? commercialUrl : 'https://github.com/anusornc/ResearchPal/issues/new'}
              target="_blank" rel="noopener noreferrer">{section === 'terms' ? t.commercial : t.contactLabel} <ExternalLink size={14}/></a>
            {t.contact}
          </p>
        </>}
        {section === 'license' && <>
          <p>{t.licenseNote}</p>
          <a className="notice-file" href="/LICENSE" download="ResearchPal-LICENSE.txt"><Download/>{t.download}</a>
          <LicenseText/>
        </>}
        {section === 'notices' && <>
          <p>{t.noticesNote}</p>
          {files.map(([label, path]) =>
            <a className="notice-file" key={path} href={path} download><Download/>{label}</a>)}
        </>}
      </article>
    </div>
  </dialog>
}
