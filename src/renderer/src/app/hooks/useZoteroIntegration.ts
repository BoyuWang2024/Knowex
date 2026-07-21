import { useState } from 'react'
import type { OpenDocumentResult, ZoteroAttachment, ZoteroConnectionStatus, ZoteroOpenOptions, ZoteroWebSettingsPublic } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { toUserMessage } from '../errors'
import type { AppNotice } from './useNotice'

interface Options {
  webSettings: ZoteroWebSettingsPublic
  loadResult(result: OpenDocumentResult): Promise<void>
  flash(kind: AppNotice['kind'], text: string): void
}

export function useZoteroIntegration({ webSettings, loadResult, flash }: Options) {
  const { t } = useI18n()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [status, setStatus] = useState<ZoteroConnectionStatus>()
  const [attachments, setAttachments] = useState<ZoteroAttachment[]>([])
  const [pendingAttachment, setPendingAttachment] = useState<ZoteroAttachment>()

  const load = async (): Promise<void> => {
    setLoading(true)
    setError(undefined)
    try {
      const nextStatus = await window.knowex.zotero.check()
      setStatus(nextStatus)
      setAttachments(nextStatus.state === 'ready' ? await window.knowex.zotero.list() : [])
    } catch (reason) {
      setStatus({ state: 'error', message: t('notice.zoteroFailed') })
      setError(toUserMessage(reason, t('error.unknown')))
    } finally { setLoading(false) }
  }

  const show = (): void => {
    setDialogOpen(true)
    setStatus(undefined)
    void load()
  }

  const prepare = (attachment: ZoteroAttachment): void => {
    setPendingAttachment(attachment)
    setDialogOpen(false)
  }

  const open = async (options: ZoteroOpenOptions): Promise<void> => {
    if (!pendingAttachment) return
    setLoading(true)
    try {
      const opened = await window.knowex.zotero.open(pendingAttachment.key, options)
      await loadResult(opened.result)
      setPendingAttachment(undefined)
      if (opened.importedCount || opened.exportedCount) flash('success', t('notice.zoteroSyncDone', { imported: opened.importedCount, exported: opened.exportedCount }))
    } catch (reason) {
      const message = toUserMessage(reason, t('error.unknown'))
      setError(message)
      flash('error', message)
    } finally { setLoading(false) }
  }

  return {
    dialogOpen, setDialogOpen, loading, error, status, attachments, pendingAttachment, setPendingAttachment,
    webConfigured: webSettings.configured, load, show, prepare, open
  }
}
