/** Memory synthesis is an explicit read-only action over recalled facts; results are not saved automatically. */
import { useState } from 'react'
import type { MemorySynthesizeResult } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemorySynthesisPanel({ documentId }: { documentId?: string }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<MemorySynthesizeResult>()
  const [busy, setBusy] = useState(false)
  return (
    <div className="memory-panel">
      <label className="field"><span>{text.question}</span><textarea aria-label={text.question} value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
      <button type="button" className="button primary" disabled={busy || !question.trim() || !documentId} onClick={async () => { setBusy(true); try { setResult(await window.knowex.memory.synthesize({ question, destinationDocumentId: documentId ?? 'current' })) } finally { setBusy(false) } }}>{text.synthesize}</button>
      {result && <section className="memory-synthesis-result" aria-live="polite"><h3>{text.answer}</h3><pre>{result.answer}</pre><h4>{text.citations}</h4>{result.citations.map((citation) => <span key={citation.factId} className="memory-chip">{citation.label}</span>)}<h4>{text.contradictions}</h4>{result.contradictions.length ? result.contradictions.map((item) => <p key={item}>{item}</p>) : <p>{text.none}</p>}<h4>{text.gaps}</h4>{result.gaps.length ? result.gaps.map((item) => <p key={item}>{item}</p>) : <p>{text.none}</p>}</section>}
    </div>
  )
}
