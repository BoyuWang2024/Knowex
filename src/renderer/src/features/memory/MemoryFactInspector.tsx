/** Shared citation/entity detail loader. Always re-resolves a fact through the
 * scoped IPC facade and ignores responses belonging to a previous selection. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MemoryFact } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'
import { MemoryFactDetail } from './MemoryFactDetail'

export function MemoryFactInspector({ factId, onChanged }: { factId: string; onChanged?(): void }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [fact, setFact] = useState<MemoryFact>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const generation = useRef(0)
  const load = useCallback(async () => {
    const current = ++generation.current
    setLoading(true); setError('')
    try {
      const next = await window.knowex.memory.getFact({ factId })
      if (current === generation.current) setFact(next)
    } catch (cause) {
      if (current === generation.current) setError(cause instanceof Error ? cause.message : String(cause))
    } finally { if (current === generation.current) setLoading(false) }
  }, [factId])
  useEffect(() => { setFact(undefined); void load(); return () => { generation.current++ } }, [load])
  return <section className="memory-fact-inspector" aria-label={text.details} aria-busy={loading}>
    {loading && <p role="status">{text.loading}</p>}
    {error && <div role="alert">{error}<button type="button" className="button" onClick={() => void load()}>{text.retry}</button></div>}
    {fact && <MemoryFactDetail key={fact.id} fact={fact} onChanged={async () => { await load(); onChanged?.() }} />}
    {!loading && !error && !fact && <p>{text.factUnavailable}</p>}
  </section>
}
