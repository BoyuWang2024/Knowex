/** Memory search panel filters renderer-safe facts returned by the typed Memory preload API. */
import { useEffect, useMemo, useState } from 'react'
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
  const refresh = async (): Promise<void> => {
    const next = await window.knowex.memory.listFacts()
    setFacts(next)
    setSelectedId((current) => current && next.some((fact) => fact.id === current) ? current : next[0]?.id)
  }
  useEffect(() => { void refresh() }, [refreshKey])
  const visible = useMemo(() => facts.filter((fact) => !query.trim() || `${fact.claim} ${fact.kind} ${fact.entitySlugs.join(' ')}`.toLowerCase().includes(query.toLowerCase())).slice(0, 100), [facts, query])
  const selected = visible.find((fact) => fact.id === selectedId) ?? visible[0]
  return (
    <div className="memory-search-grid">
      <section className="memory-list-pane" aria-label={text.query}>
        <input aria-label={text.query} value={query} placeholder={text.query} onChange={(event) => setQuery(event.target.value)} />
        {visible.length === 0 && <p className="empty-copy">{text.noFacts}</p>}
        {visible.map((fact) => <MemoryFactCard key={fact.id} fact={fact} language={language} selected={fact.id === selected?.id} onSelect={() => setSelectedId(fact.id)} />)}
      </section>
      <MemoryFactDetail fact={selected} onChanged={() => void refresh()} />
    </div>
  )
}
