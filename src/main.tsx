import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { FirstUse } from './legal/FirstUse.tsx'
import './styles.css'
import './reader/reader.css'
import './components/assistant.css'
import './components/settings.css'
import './components/notebook.css'
import './components/library.css'
import './responsive.css'
import './components/guides.css'
import './components/aiGuide.css'
import './ocr/ocr.css'
import './reader/speech.css'

if (import.meta.env.MODE === 'tablet') {
  const { setupTablet } = await import('./tablet/native.ts')
  setupTablet()
}

createRoot(document.getElementById('root')!).render(<FirstUse><App /></FirstUse>)
