import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'
import './reader/reader.css'
import './components/assistant.css'
import './components/settings.css'
import './components/notebook.css'
import './components/library.css'
import './responsive.css'
import './components/guides.css'
import './ocr/ocr.css'
import './reader/speech.css'

createRoot(document.getElementById('root')!).render(<App />)
