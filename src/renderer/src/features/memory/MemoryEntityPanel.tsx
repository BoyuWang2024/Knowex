/** Entity search stays in the personal/current-workspace scope. Entity rows
 * expose their saved facts, and stale reads cannot replace a newer query. */
import { useEffect, useState } from 'react'
import type { MemoryEntityResult, MemoryFact } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { EntityList } from './EntityList'
import { MemoryFactInspector } from './MemoryFactInspector'
import { MEMORY_TEXT } from './memory-text'

export function MemoryEntityPanel({ refreshKey = 0 }: { refreshKey?: number }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<MemoryEntityResult>()
  const [facts, setFacts] = useState<MemoryFact[]>([])
  const [selectedSlug, setSelectedSlug] = useState<string>()
  const [selectedId, setSelectedId] = useState<string>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let current = true
    if (!query.trim()) { setResult(undefined); setFacts([]); setSelectedId(undefined); setError(''); setLoading(false); return }
    setLoading(true); setError('')
    const handle = window.setTimeout(() => {
      void Promise.all([window.knowex.memory.entity({ query }), window.knowex.memory.listFacts()]).then(([next, records]) => {
        if (!current) return
        setResult(next); setFacts(records)
        setSelectedSlug(previous => next.entities.some(entity => entity.slug === previous) ? previous : next.entities[0]?.slug)
        setSelectedId(previous => next.entities.some(entity => entity.factIds.includes(previous ?? '')) ? previous : undefined)
      }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : String(cause)) }).finally(() => { if (current) setLoading(false) })
    }, 150)
    return () => { current = false; window.clearTimeout(handle) }
  }, [query, retry, refreshKey])
  const selected = result?.entities.find(entity => entity.slug === selectedSlug)
  return (
    <div className="memory-panel memory-entity-panel" aria-busy={loading}>
      <p className="memory-note">{text.entityScopeHint}</p>
      <label className="field"><span>{text.entity}</span><input aria-label={text.entity} maxLength={500} value={query} onChange={event => { setQuery(event.target.value); setSelectedId(undefined) }} /></label>
      {loading && <p role="status">{text.loading}</p>}
      {error && <div role="alert">{error}<button type="button" className="button" onClick={() => setRetry(value => value + 1)}>{text.retry}</button></div>}
      {query.trim() && !loading && !error && <EntityList result={result} language={language} selectedSlug={selectedSlug} onOpen={slug => { setSelectedSlug(slug); setSelectedId(undefined) }} />}
      {selected && !loading && !error && <div className="memory-entity-facts">
        {facts.filter(fact => selected.factIds.includes(fact.id)).map(fact => <button key={fact.id} type="button" className={`memory-fact-card ${selectedId === fact.id ? 'active' : ''}`} onClick={() => setSelectedId(fact.id)}><strong>{fact.claim}</strong></button>)}
      </div>}
      {selectedId && <MemoryFactInspector key={selectedId} factId={selectedId} onChanged={() => setRetry(value => value + 1)} />}
    </div>
  )
}
