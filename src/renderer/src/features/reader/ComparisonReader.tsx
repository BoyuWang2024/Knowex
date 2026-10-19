/** Second document pane reuses the document session and PDF reader authorities.
 * Its page, zoom and selection are independent; note editing is handed to App. */
import type { PersistentEvidenceTool } from '../research/evidence-workflow'
import { useI18n } from '../../i18n/I18nProvider'
import { useEffect } from 'react'
import { useDocumentSession } from '../../app/hooks/useDocumentSession'
import { saveReadingResume } from '../../app/reading-resume'
import { PdfReader } from './PdfReader'

export function ComparisonReader({ documentId, onActivate, onError, onNotice }: {
  documentId: string
  onActivate(id: string, regionId?: string, tool?: PersistentEvidenceTool, remove?: boolean): void
  onError(error: unknown): void
  onNotice(kind: 'success' | 'error', text: string): void
}): React.JSX.Element {
  const { language } = useI18n()
  const session = useDocumentSession({ flash: onNotice, showError: onError, onRestore: () => undefined, persistTabs: false })
  const initialize = async (): Promise<void> => {
    try {
      const [workspace, documents] = await Promise.all([window.knowex.workspace.get(), window.knowex.document.list()])
      await session.initialize(workspace, documents, documentId)
    } catch (error) { onError(error) }
  }
  useEffect(() => { void initialize() }, [documentId])
  useEffect(() => {
    if (!session.current) return
    let alive = true
    void window.knowex.workspace.get().then(workspace => {
      if (alive && workspace.path && workspace.path === session.current?.workspacePath) saveReadingResume(localStorage, workspace.path, { version: 1, documentId, page: session.page, scale: session.scale, view: 'reader', activeRegionId: session.activeRegionId }, false)
    }).catch(onError)
    return () => { alive = false }
  }, [session.current?.document.id, session.page, session.scale, session.activeRegionId])
  if (!session.current) return <div className="welcome"><button className="button" disabled={session.busy} onClick={() => void initialize()}>{session.busy ? '…' : language === 'en-US' ? 'Reload' : '重新加载'}</button></div>
  return <PdfReader autoFitWidth preferenceScope={`${session.workspace.path}:${documentId}`} onRetry={() => void session.reloadCurrent()} bytes={session.current.bytes} page={session.page} scale={session.scale} tool={session.activeTool} regions={session.regions}
    onPageChange={session.setPage} onScaleChange={session.setScale} onToolChange={session.setActiveTool}
    onReady={count => { session.setTotalPages(count); session.setPage(value => Math.min(value, count)) }}
    onCapture={(page, rect, image, tool) => { void session.capture(page, rect, image).then(region => { if (region) onActivate(documentId, region.note.id, tool) }) }}
    onCreateMarkup={(input, tool) => { void session.createMarkup(input, Boolean(tool)).then(region => { if (region && tool) onActivate(documentId, region.note.id, tool) }) }}
    onRegionClick={id => onActivate(documentId, id)} onClearRegionSelection={() => session.setActiveRegionId(undefined)}
    onDeleteRegion={id => onActivate(documentId, id, undefined, true)} />
}
