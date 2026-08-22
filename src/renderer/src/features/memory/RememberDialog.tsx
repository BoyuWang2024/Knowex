/** Manual Memory capture dialog; turns a selected annotation into a validated Memory IPC request without renderer-side ids or provenance authority. */
import { useEffect, useState } from 'react'
import type { MemoryKind, MemoryLayer, MemoryNotability } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

interface Props {
  open: boolean
  initialClaim?: string
  documentId?: string
  regionId?: string
  onClose(): void
  onRemembered(): void
  onError(error: unknown): void
}

export function RememberDialog({ open, initialClaim = '', documentId, regionId, onClose, onRemembered, onError }: Props): React.JSX.Element | null {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [claim, setClaim] = useState(initialClaim)
  const [layer, setLayer] = useState<MemoryLayer>(documentId || regionId ? 'research' : 'workspace')
  const [kind, setKind] = useState<MemoryKind>('fact')
  const [notability, setNotability] = useState<MemoryNotability>('medium')
  const [context, setContext] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setClaim(initialClaim)
    setContext('')
    setLayer(documentId || regionId ? 'research' : 'workspace')
    setKind('fact')
    setNotability('medium')
  }, [documentId, initialClaim, open, regionId])

  if (!open) return null

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      await window.knowex.memory.remember({
        layer,
        claim,
        kind,
        notability,
        documentId,
        regionId,
        context: context || undefined,
        evidenceLevel: layer === 'research' ? 'direct_quote' : 'user_assertion'
      })
      onRemembered()
      onClose()
    } catch (error) {
      onError(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="dialog memory-dialog" role="dialog" aria-modal="true" aria-labelledby="remember-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h2 id="remember-title">{text.remember}</h2>
          <button type="button" className="icon-button" aria-label={text.close} onClick={onClose}>X</button>
        </div>
        <label className="field"><span>{text.claim}</span><textarea aria-label={text.claim} value={claim} onChange={(event) => setClaim(event.target.value)} /></label>
        <label className="field"><span>{text.scope}</span><select value={layer} onChange={(event) => setLayer(event.target.value as MemoryLayer)}><option value="profile">{text.profile}</option><option value="workspace">{text.workspace}</option><option value="research">{text.research}</option></select></label>
        <label className="field"><span>{text.kind}</span><select value={kind} onChange={(event) => setKind(event.target.value as MemoryKind)}><option value="fact">{text.fact}</option><option value="preference">{text.preference}</option><option value="commitment">{text.commitment}</option><option value="belief">{text.belief}</option><option value="event">{text.event}</option></select></label>
        <label className="field"><span>{text.notability}</span><select value={notability} onChange={(event) => setNotability(event.target.value as MemoryNotability)}><option value="high">{text.high}</option><option value="medium">{text.medium}</option><option value="low">{text.low}</option></select></label>
        <label className="field"><span>{text.evidence}</span><textarea aria-label={text.evidence} value={context} onChange={(event) => setContext(event.target.value)} /></label>
        {kind === 'belief' && <p className="settings-help">{text.beliefsLowerPriority}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose}>{text.cancel}</button>
          <button type="button" className="button primary" disabled={saving || !claim.trim()} onClick={() => void save()}>{saving ? text.saving : text.remember}</button>
        </div>
      </section>
    </div>
  )
}
