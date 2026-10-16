/** Workspace path inspection uses typed read-only IPC. Only the current open
 * request can update the display; close/retry invalidates stale results. */
import { Clipboard, FileText, FolderOpen, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useModalFocus } from '../../components/useModalFocus'
import type { WorkspacePaths } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  open: boolean
  documentId?: string
  onClose(): void
  onError(error: unknown): void
}

export function StoragePathsDialog({ open, documentId, onClose, onError }: Props): React.JSX.Element | null {
  const { t } = useI18n()
  const [paths, setPaths] = useState<WorkspacePaths | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const dialogRef = useModalFocus(open, onClose)

  useEffect(() => {
    if (!open) return
    let current = true
    setPaths(null); setLoading(true); setError('')
    void window.knowex.workspace.paths(documentId).then(value => { if (current) setPaths(value) }).catch(cause => {
      if (current) setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [open, documentId, retry])

  if (!open) return null
  const copy = async (value: string | null): Promise<void> => {
    if (!value) return
    try { await navigator.clipboard.writeText(value) } catch (error) { onError(error) }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section ref={dialogRef} className="dialog storage-paths-dialog" role="dialog" aria-modal="true" aria-labelledby="storage-paths-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header"><h2 id="storage-paths-title">{t('paths.title')}</h2><button type="button" className="icon-button" aria-label={t('common.close')} onClick={onClose}><X size={18} /></button></div>
        {loading ? <p role="status">{t('paths.loading')}</p> : error ? <div className="inline-error" role="alert">{error}<button type="button" className="button" onClick={() => setRetry(value => value + 1)}>{t('paths.retry')}</button></div> : !paths?.workspacePath ? <p className="empty-copy">{t('paths.empty')}</p> : <div className="path-list">
          <PathRow label={t('paths.workspace')} value={paths.workspacePath} onCopy={() => void copy(paths.workspacePath)} />
          <PathRow label={t('paths.notes')} value={paths.notesDirectory} onCopy={() => void copy(paths.notesDirectory)} />
          <PathRow label={t('paths.temporary')} value={paths.temporaryDirectory} onCopy={() => void copy(paths.temporaryDirectory)} />
          <PathRow label={t('paths.recycleBin')} value={paths.recycleBinIndexPath} onCopy={() => void copy(paths.recycleBinIndexPath)} />
          <PathRow label={t('paths.currentNote')} value={paths.documentNotePath} emptyText={t('paths.noDocument')} onCopy={() => void copy(paths.documentNotePath)} />
        </div>}
        <div className="dialog-actions">
          <button type="button" className="button" disabled={loading || !paths?.workspacePath} onClick={() => void window.knowex.workspace.open().catch(onError)}><FolderOpen size={15} />{t('paths.openWorkspace')}</button>
          <button type="button" className="button primary" disabled={loading || !documentId || !paths?.workspacePath} onClick={() => documentId && void window.knowex.workspace.revealNote(documentId).catch(onError)}><FileText size={15} />{t('paths.revealNote')}</button>
          <button type="button" className="button" onClick={onClose}>{t('common.close')}</button>
        </div>
      </section>
    </div>
  )
}

function PathRow({ label, value, emptyText = '—', onCopy }: { label: string; value: string | null; emptyText?: string; onCopy(): void }): React.JSX.Element {
  const { t } = useI18n()
  return <div className="path-row"><span>{label}</span><code>{value ?? emptyText}</code><button type="button" className="icon-button" disabled={!value} title={t('paths.copy')} aria-label={`${t('paths.copy')}: ${label}`} onClick={onCopy}><Clipboard size={14} /></button></div>
}
