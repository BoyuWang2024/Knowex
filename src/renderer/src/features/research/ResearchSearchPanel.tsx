/** Keeps Exa's existing API workflow alongside provider-neutral AI research.
 * Switching methods cancels the unmounted AI task and retains connection drafts. */
import { useState } from 'react'
import { ExaSearchPanel } from '../exa/ExaSearchPanel'
import { AIResearchPanel } from './AIResearchPanel'
import { useI18n } from '../../i18n/I18nProvider'
export function ResearchSearchPanel(props: { context?: string; initialQuery?: string; compact?: boolean; onConfigure(): void; onConfigureAI(): void }): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const [method, setMethod] = useState('exa')
  return <div className="research-search-panel">
    <label className="field"><span>{en ? 'Search method' : '检索方式'}</span><select value={method} onChange={event => setMethod(event.target.value)}>
      <option value="exa">Exa API</option><option value="ai">{en ? 'AI connection (API / local CLI)' : 'AI 连接（API / 本机 CLI）'}</option>
    </select></label>
    {method === 'exa' ? <ExaSearchPanel {...props} /> : <AIResearchPanel context={props.context} initialQuery={props.initialQuery} onConfigure={props.onConfigureAI} />}
  </div>
}
