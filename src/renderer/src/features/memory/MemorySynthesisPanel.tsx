/** Read-only local summary of canonical facts. Citation details stay alongside
 * the answer so inspecting evidence does not discard the question or result. */
import { useEffect, useRef, useState } from 'react'
import type { MemorySynthesizeResult } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'
import { MemoryFactInspector } from './MemoryFactInspector'

export function MemorySynthesisPanel({ documentId }: { documentId?: string }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<MemorySynthesizeResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<string>()
  const [stale, setStale] = useState(false)
  const pending = useRef(false)
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [])
  const synthesize = async () => {
    if (pending.current || !question.trim()) return
    pending.current = true; setBusy(true); setError('')
    const current = ++generation.current
    try {
      const next = await window.knowex.memory.synthesize({ question, destinationDocumentId: documentId, language })
      if (current === generation.current) { setResult(next); setSelectedId(undefined); setStale(false) }
    } catch (cause) {
      if (current === generation.current) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      pending.current = false
      if (current === generation.current) setBusy(false)
    }
  }
  return (
    <div className="memory-panel memory-synthesis-panel" aria-busy={busy}>
      <p className="memory-note">{text.synthesisHint}</p>
      <label className="field"><span>{text.question}</span><textarea aria-label={text.question} maxLength={20000} disabled={busy} value={question} onChange={event => setQuestion(event.target.value)} /></label>
      <div className="memory-inline-actions"><button type="button" className="button primary" disabled={busy || !question.trim()} onClick={() => void synthesize()}>{busy ? text.loading : text.synthesize}</button></div>
      {error && <p role="alert">{error}</p>}
      {stale && <p role="status">{text.synthesisStale}</p>}
      {result && <section className="memory-synthesis-result" aria-live="polite">
        <h3>{text.answer}</h3><pre>{result.answer}</pre>
        <h4>{text.citations}</h4><div className="memory-inline-actions memory-citations">{result.citations.map(citation => <button key={citation.factId} type="button" aria-label={`${text.details} ${citation.label}`} aria-pressed={selectedId === citation.factId} onClick={() => setSelectedId(citation.factId)}>{citation.label}</button>)}{!result.citations.length && text.none}</div>
        {result.contradictions.length > 0 && <><h4>{text.possibleContradictions}</h4>{result.contradictions.map(item => <p key={item}>{item}</p>)}</>}
        {result.gaps.length > 0 && <><h4>{text.gaps}</h4>{result.gaps.map(item => <p key={item}>{item}</p>)}</>}
      </section>}
      {selectedId && <MemoryFactInspector key={selectedId} factId={selectedId} onChanged={() => setStale(true)} />}
    </div>
  )
}
