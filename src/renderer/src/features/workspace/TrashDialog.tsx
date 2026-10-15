/** Workspace trash retains the last readable list on failure. Request ownership
 * prevents closed/reopened views receiving stale results; cleanup intents stay
 * visible and cannot be restored after their screenshot may have been removed. */
import { FileText, Highlighter, Image, MapPin, RotateCcw, Trash2, X, XCircle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { annotationKind, type DocumentRecord, type TrashedRegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { useModalFocus } from '../../components/useModalFocus'

interface Props {
  open: boolean
  documents: DocumentRecord[]
  onClose(): void
  onChanged(documentId: string): Promise<void>
}

export function TrashDialog({ open, documents, onClose, onChanged }: Props): React.JSX.Element | null {
  const { t } = useI18n()
  const [entries, setEntries] = useState<TrashedRegionRecord[]>([])
  const [busyId, setBusyId] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const lifecycle = useRef(0), readSequence = useRef(0), changing = useRef(false)
  const names = useMemo(() => new Map(documents.map(document => [document.id, document.title])), [documents])
  const dialogRef = useModalFocus(open, onClose, !busyId)

  const load = useCallback(async (clearError = true): Promise<void> => {
    const owner = lifecycle.current, request = ++readSequence.current
    setLoading(true)
    if (clearError) setError('')
    try {
      const next = await window.knowex.region.listTrash()
      if (owner === lifecycle.current && request === readSequence.current) setEntries(next)
    } catch (cause) {
      if (owner === lifecycle.current && request === readSequence.current) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (owner === lifecycle.current && request === readSequence.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    lifecycle.current++; readSequence.current++; changing.current = false; setBusyId(undefined)
    if (open) void load()
    return () => { lifecycle.current++; readSequence.current++ }
  }, [open, load])
  if (!open) return null

  const change = async (entry: TrashedRegionRecord, action: 'restore' | 'purge'): Promise<void> => {
    if (changing.current || loading) return
    if (action === 'purge' && !entry.purgePending && !window.confirm(t('region.purgeConfirm'))) return
    const id = entry.region.note.id, owner = lifecycle.current
    changing.current = true; readSequence.current++; setBusyId(id); setError('')
    try {
      if (action === 'restore') await window.knowex.region.restore(id)
      else await window.knowex.region.purge(id)
      if (owner !== lifecycle.current) return
      setEntries(value => value.filter(item => item.region.note.id !== id))
      try { await onChanged(entry.region.asset.anchor.documentId) }
      catch { if (owner === lifecycle.current) setError(t('trash.refreshAfterChangeFailed')) }
    } catch (cause) {
      if (owner !== lifecycle.current) return
      setError(cause instanceof Error ? cause.message : String(cause))
      // Refresh pending-cleanup metadata without hiding the mutation failure.
      await load(false)
    } finally {
      if (owner === lifecycle.current) { changing.current = false; setBusyId(undefined) }
    }
  }

  return <div className="dialog-backdrop trash-backdrop" role="presentation" onMouseDown={() => { if (!changing.current) onClose() }}>
    <section ref={dialogRef} className="dialog trash-dialog" role="dialog" aria-modal="true" aria-labelledby="trash-title" onMouseDown={event => event.stopPropagation()}>
      <div className="dialog-header"><h2 id="trash-title">{t('trash.title')}</h2><button type="button" className="icon-button" aria-label={t('common.close')} disabled={Boolean(busyId)} onClick={onClose}><X size={18} /></button></div>
      <div className="trash-toolbar"><Trash2 size={18} /><span><strong>{t('trash.count', { count: entries.length })}</strong><small>{t('trash.retention')}</small></span><button type="button" className="button" disabled={loading || Boolean(busyId)} onClick={() => void load()}>{t('trash.refresh')}</button></div>
      {loading && <p role="status">{t('trash.loading')}</p>}
      {error && <p role="alert" className="inline-error">{error}</p>}
      <div className="trash-page-list" tabIndex={0} aria-label={t('trash.title')}>
        {!loading && !error && entries.length === 0 && <div className="trash-page-empty"><Trash2 size={34} /><h3>{t('region.trashEmpty')}</h3><p>{t('trash.emptyHint')}</p></div>}
        {entries.map(entry => {
          const region = entry.region, kind = annotationKind(region)
          const remaining = Math.max(0, Math.ceil((new Date(entry.purgeAfter).getTime() - Date.now()) / 86_400_000))
          return <article className="trash-page-row" key={region.note.id}>
            <div className="trash-page-preview">{kind === 'snapshot' && region.asset.previewDataUrl
              ? <img src={region.asset.previewDataUrl} alt="" />
              : kind === 'highlight' || kind === 'underline' ? <Highlighter size={22} /> : kind === 'note' ? <MapPin size={22} /> : kind === 'zotero' ? <FileText size={22} /> : <Image size={22} />}</div>
            <div className="trash-page-copy"><strong>{region.note.title || t(kind === 'highlight' ? 'region.highlight' : kind === 'underline' ? 'region.underline' : kind === 'note' ? 'region.note' : kind === 'zotero' ? 'region.zotero' : 'region.untitled')}</strong><span>{names.get(region.asset.anchor.documentId) || region.asset.anchor.documentId}</span><small>{t('common.page', { page: region.asset.anchor.pageOrSlide })} · {t('trash.daysLeft', { count: remaining })}</small>
              {entry.purgePending && <p className="trash-cleanup-status">{t('trash.cleanupPending')}</p>}
              {region.asset.previewUnavailable && <p>{t('region.previewMissing')}</p>}
            </div>
            <div className="trash-page-actions"><button type="button" className="button" disabled={loading || Boolean(busyId) || entry.purgePending} onClick={() => void change(entry, 'restore')}><RotateCcw size={14} />{t('region.restore')}</button><button type="button" className="button danger-ghost" disabled={loading || Boolean(busyId)} onClick={() => void change(entry, 'purge')}><XCircle size={14} />{t(entry.purgePending ? 'trash.retryCleanup' : 'region.purge')}</button></div>
          </article>
        })}
      </div>
      <div className="dialog-actions"><button type="button" className="button primary" disabled={Boolean(busyId)} onClick={onClose}>{t('common.close')}</button></div>
    </section>
  </div>
}