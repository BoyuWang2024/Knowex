/** Memory entity browser uses backend entity grouping and keeps cross-workspace inclusion explicit. */
import { useEffect, useState } from 'react'
import type { MemoryEntityResult } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { EntityList } from './EntityList'
import { MEMORY_TEXT } from './memory-text'

export function MemoryEntityPanel(): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [query, setQuery] = useState('')
  const [crossWorkspace, setCrossWorkspace] = useState(false)
  const [result, setResult] = useState<MemoryEntityResult>()
  useEffect(() => {
    if (!query.trim()) { setResult(undefined); return }
    const handle = window.setTimeout(() => {
      void window.knowex.memory.entity({ query, sourceIds: crossWorkspace ? undefined : [] }).then(setResult)
    }, 150)
    return () => window.clearTimeout(handle)
  }, [query, crossWorkspace])
  return (
    <div className="memory-panel">
      <label className="field"><span>{text.entity}</span><input aria-label={text.entity} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="checkbox-field"><input type="checkbox" checked={crossWorkspace} onChange={(event) => setCrossWorkspace(event.target.checked)} /><span>{text.includeCrossWorkspace}</span></label>
      <EntityList result={result} language={language} onOpen={setQuery} />
    </div>
  )
}
