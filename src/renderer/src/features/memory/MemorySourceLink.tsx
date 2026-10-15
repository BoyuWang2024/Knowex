/** Resolve a scoped source via main, then delegate document navigation to the
 * application. File-only sources are revealed by main without exposing paths. */
import { ExternalLink } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import type { MemoryFact } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MemorySourceNavigationContext } from './memory-navigation'
import { MEMORY_TEXT } from './memory-text'

export function MemorySourceLink({ fact }: { fact: MemoryFact }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const navigate = useContext(MemorySourceNavigationContext)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revealed, setRevealed] = useState(false)
  const current = useRef(true)
  useEffect(() => { current.current = true; return () => { current.current = false } }, [])
  const open = async () => {
    if (busy) return
    setBusy(true); setError(''); setRevealed(false)
    try {
      const source = await window.knowex.memory.revealSource({ factId: fact.id })
      if (!current.current) return
      if (source.documentId) {
        if (!navigate) throw new Error(text.sourceUnavailable)
        await navigate(source)
      } else setRevealed(true)
    } catch (cause) { if (current.current) setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { if (current.current) setBusy(false) }
  }
  return <div className="memory-source-action">
    <button type="button" className="memory-source-link" disabled={busy} onClick={() => void open()}><ExternalLink size={14} /><span>{busy ? text.loading : fact.documentId ? text.openDocumentSource : text.revealMemoryFile}</span></button>
    {error && <p role="alert">{error}</p>}
    {revealed && <p role="status">{text.memoryFileRevealed}</p>}
  </div>
}
