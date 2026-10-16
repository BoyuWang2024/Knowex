/** Renderer entry: providers own language, App owns saved appearance; load token
 * overrides after feature styles so previewed and applied fonts stay consistent. */
import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './app/App'
import { I18nProvider } from './i18n/I18nProvider'
import './styles/global.css'
import './styles/memory.css'
import './styles/video.css'
import './styles/ocr.css'
import './styles/appearance.css'
import './styles/workspace.css'
import './styles/library.css'
import './styles/ai-controls.css'
import './styles/skills.css'
import './styles/startup.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider><App /></I18nProvider>
  </React.StrictMode>
)
