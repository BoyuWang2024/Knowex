/** Memory search panel filters renderer-safe facts returned by the typed Memory preload API. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MemoryFact } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MemoryFactCard } from './MemoryFactCard'
import { MemoryFactDetail } from './MemoryFactDetail'
import { MEMORY_TEXT } from './memory-text'

export function MemorySearchPanel({ refreshKey = 0 }: { refreshKey?: number }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [facts, setFacts] = useState<MemoryFact[]>([])
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const readSequence = useRef(0)
  // Retain the last successful list after a read failure so a retry never erases
  // the selected fact or disguises an unavailable store as an empty one.
  const refresh = useCallback(async (): Promise<void> => {
    const sequence = ++readSequence.current
    setLoading(true)
    setError(undefined)
    try {
      const next = await window.knowex.memory.listFacts()
      if (sequence !== readSequence.current) return
      setFacts(next)
      setSelectedId((current) => current && next.some((fact) => fact.id === current) ? current : next[0]?.id)
    } catch (cause) {
      if (sequence === readSequence.current) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (sequence === readSequence.current) setLoading(false)
    }
  }, [])
  useEffect(() => { void refresh() }, [refreshKey, refresh])
  useEffect(() => () => { readSequence.current++ }, [])
  const visible = useMemo(() => facts.filter((fact) => !query.trim() || `${fact.claim} ${fact.kind} ${fact.entitySlugs.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 100), [facts, query])
  const selected = visible.find((fact) => fact.id === selectedId) ?? visible[0]
  return (
    <div className="memory-search-grid">
      <section className="memory-list-pane" aria-label={text.query}>
        <input aria-label={text.query} value={query} placeholder={text.query} onChange={(event) => setQuery(event.target.value)} />
        {loading && <p role="status">{text.loading}</p>}
        {error && <div role="alert" className="inline-error">{error}<button type="button" className="button" onClick={() => void refresh()}>{text.retry}</button></div>}
        {!loading && !error && visible.length === 0 && <p className="empty-copy">{text.noFacts}</p>}
        {visible.map((fact) => <MemoryFactCard key={fact.id} fact={fact} language={language} selected={fact.id === selected?.id} onSelect={() => setSelectedId(fact.id)} />)}
      </section>
      <MemoryFactDetail key={selected?.id} fact={selected} onChanged={refresh} />
    </div>
  )
}
