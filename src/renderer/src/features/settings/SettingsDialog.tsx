import { KeyRound, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AIProviderPresetPublic, AISettingsPublic, AppSettingsPublic, ZoteroWebSettingsPublic } from '@shared/domain/models'
import type { AppLanguage } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { AIConnectionsPanel } from './ai/AIConnectionsPanel'

interface Props {
  open: boolean
  settings: AISettingsPublic
  providerPresets: AIProviderPresetPublic[]
  zoteroSettings: ZoteroWebSettingsPublic
  appSettings: AppSettingsPublic
  onClose(): void
  onAISettingsChanged(settings: AISettingsPublic): void
  onSaveZotero(input: { userId: string; apiKey?: string }): Promise<void>
  onSaveApp(input: AppSettingsPublic): Promise<void>
  onError(error: unknown): void
}

export function SettingsDialog({ open, settings, providerPresets, zoteroSettings, appSettings, onClose, onAISettingsChanged, onSaveZotero, onSaveApp, onError }: Props): React.JSX.Element | null {
  const { t, language, setLanguage } = useI18n()
  const [saving, setSaving] = useState(false)
  const [zoteroUserId, setZoteroUserId] = useState(zoteroSettings.userId)
  const [zoteroApiKey, setZoteroApiKey] = useState('')
  const [captureShortcut, setCaptureShortcut] = useState(appSettings.captureShortcut)
  const [cleanupTempOnExit, setCleanupTempOnExit] = useState(appSettings.cleanupTempOnExit)
  const [zoteroAutoSync, setZoteroAutoSync] = useState(appSettings.zoteroAutoSync)
  const [confirmAnnotationDelete, setConfirmAnnotationDelete] = useState(appSettings.confirmAnnotationDelete)

  useEffect(() => { setZoteroUserId(zoteroSettings.userId); setZoteroApiKey(''); setCaptureShortcut(appSettings.captureShortcut); setCleanupTempOnExit(appSettings.cleanupTempOnExit); setZoteroAutoSync(appSettings.zoteroAutoSync); setConfirmAnnotationDelete(appSettings.confirmAnnotationDelete) }, [zoteroSettings, appSettings, open])
  if (!open) return null
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header"><h2 id="settings-title">{t('settings.title')}</h2><button type="button" className="icon-button" onClick={onClose}><X size={18} /></button></div>
        <div className="settings-section-title">{t('settings.interface')}</div>
        <label className="field"><span>{t('settings.language')}</span><select value={language} onChange={(event) => void setLanguage(event.target.value as AppLanguage)}><option value="zh-CN">{t('settings.chinese')}</option><option value="en-US">{t('settings.english')}</option></select></label>
        <div className="settings-section-title">{t('settings.capture')}</div>
        <label className="field"><span>{t('settings.captureShortcut')}</span><input value={captureShortcut} placeholder="CommandOrControl+Alt+K" onChange={(event) => setCaptureShortcut(event.target.value)} /></label>
        <p className="settings-help">{t('settings.captureShortcutHint')}</p>
        <label className="checkbox-field"><input type="checkbox" checked={cleanupTempOnExit} onChange={(event) => setCleanupTempOnExit(event.target.checked)} /><span>{t('settings.cleanupTemp')}</span></label>
        <label className="checkbox-field"><input type="checkbox" checked={zoteroAutoSync} onChange={(event) => setZoteroAutoSync(event.target.checked)} /><span>{t('settings.zoteroAutoSync')}</span></label>
        <label className="checkbox-field"><input type="checkbox" checked={confirmAnnotationDelete} onChange={(event) => setConfirmAnnotationDelete(event.target.checked)} /><span>{t('settings.confirmAnnotationDelete')}</span></label>
        <div className="settings-section-title">AI</div>
        <AIConnectionsPanel settings={settings} presets={providerPresets} onSettingsChanged={onAISettingsChanged} onError={onError} />
        <div className="settings-section-title">{t('settings.zoteroWrite')}</div>
        <div className="privacy-note"><KeyRound size={18} /><p>{t('settings.zoteroWriteHint')}</p></div>
        <label className="field"><span>{t('settings.zoteroUserId')}</span><input inputMode="numeric" value={zoteroUserId} placeholder="1234567" onChange={(event) => setZoteroUserId(event.target.value.replace(/\D/g, ''))} /></label>
        <label className="field"><span>Zotero Web API Key {zoteroSettings.configured && t('settings.keyConfigured')}</span><input type="password" autoComplete="off" value={zoteroApiKey} onChange={(event) => setZoteroApiKey(event.target.value)} /></label>
        <p className="settings-help">{t('settings.zoteroKeyHelp')} <a href="https://www.zotero.org/settings/keys" target="_blank" rel="noreferrer">zotero.org/settings/keys</a></p>
        <div className="dialog-actions"><button type="button" className="button" onClick={onClose}>{t('common.cancel')}</button><button type="button" className="button primary" disabled={saving || !captureShortcut.trim()} onClick={async () => { setSaving(true); try { await onSaveApp({ captureShortcut, cleanupTempOnExit, zoteroAutoSync, confirmAnnotationDelete }); if (zoteroUserId) await onSaveZotero({ userId: zoteroUserId, apiKey: zoteroApiKey || undefined }); onClose() } finally { setSaving(false) } }}>{t('settings.save')}</button></div>
      </section>
    </div>
  )
}
