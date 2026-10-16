/** Memory settings pane saves through typed IPC. Live settings and save receipts
 * merge only unchanged fields; edits made during an in-flight save must survive. */
import { PauseCircle, PlayCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AIConnectionPublic } from '@shared/domain/models'
import { AIModelControls } from '../ai/AIModelControls'
import { requiresMemoryExtractionConnection, type MemorySettings } from '@shared/domain/memory'
import { mergeMemorySettingsDraft } from './memory-settings-draft'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from '../memory/memory-text'

export function MemorySettingsPanel({ settings, connections, onSaved, onError }: { settings: MemorySettings; connections: AIConnectionPublic[]; onSaved(settings: MemorySettings): void; onError(error: unknown): void }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [draft, setDraft] = useState(settings)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const previousSettings = useRef(settings)
  const editRevision = useRef(0)
  const saveInFlight = useRef(false)
  const edited = (): void => { editRevision.current++; setSaved(false) }

  useEffect(() => {
    const previous = previousSettings.current
    setDraft(current => mergeMemorySettingsDraft(current, previous, settings))
    previousSettings.current = settings
  }, [settings])

  const save = async (): Promise<void> => {
    if (saveInFlight.current) return
    saveInFlight.current = true
    const submitted = draft, revision = editRevision.current
    setSaving(true)
    setSaved(false)
    try {
      const saved = await window.knowex.memory.saveSettings({ ...submitted, extractionInference: submitted.extractionInference ? { ...submitted.extractionInference, model: submitted.extractionInference.model?.trim() || undefined } : undefined })
      setDraft(current => mergeMemorySettingsDraft(current, submitted, saved))
      previousSettings.current = saved
      setSaved(revision === editRevision.current)
      onSaved(saved)
    } catch (error) {
      onError(error)
    } finally {
      saveInFlight.current = false
      setSaving(false)
    }
  }

  // Extraction can run only when the user has both opted in and selected a configured AI connection.
  const extractionNeedsProvider = requiresMemoryExtractionConnection(draft)
  const configuredConnections = connections.filter((connection) => connection.configured)
  const providerMissing = !configuredConnections.some(connection => connection.id === draft.extractionConnectionId)

  return (
    <section className="memory-settings-panel" aria-label={text.center} onChange={edited}>
      <div className="settings-card">
        <div className="privacy-note"><p>{text.localMarkdownConsent}</p></div>
        <div className="settings-toggle-list">
          <label className="checkbox-field"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} /><span>{text.consent}</span></label>
          <label className="checkbox-field"><input type="checkbox" checked={draft.injectIntoAI} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, injectIntoAI: event.target.checked })} /><span>{text.inject}</span></label>
        </div>
      </div>

      <div className="settings-card">
        <div className="settings-section-title">{text.extraction}</div>
        <label className="checkbox-field"><input type="checkbox" checked={draft.backgroundExtraction.enabled} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, backgroundExtraction: { ...draft.backgroundExtraction, enabled: event.target.checked } })} /><span>{text.enableExtraction}</span></label>
        <div className="memory-source-toggles">
          <label><input type="checkbox" checked={draft.backgroundExtraction.annotations} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, backgroundExtraction: { ...draft.backgroundExtraction, annotations: event.target.checked } })} />{text.annotations}</label>
          <label><input type="checkbox" checked={draft.backgroundExtraction.savedConversations} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, backgroundExtraction: { ...draft.backgroundExtraction, savedConversations: event.target.checked } })} />{text.conversations}</label>
          <label><input type="checkbox" checked={draft.backgroundExtraction.zoteroImports} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, backgroundExtraction: { ...draft.backgroundExtraction, zoteroImports: event.target.checked } })} />{text.zotero}</label>
        </div>
        <label className="field settings-control"><span>{text.provider}</span><select value={draft.extractionConnectionId ?? ''} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, extractionConnectionId: event.target.value || undefined, extractionInference: undefined })}><option value="">{text.selectConfiguredProvider}</option>{providerMissing && draft.extractionConnectionId && <option value={draft.extractionConnectionId} disabled>{language === 'en-US' ? 'Saved provider unavailable' : '已保存的服务不可用'}</option>}{configuredConnections.map((connection) => <option key={connection.id} value={connection.id}>{connection.name}</option>)}</select></label>
        <AIModelControls connections={configuredConnections} value={{ ...draft.extractionInference, connectionId: draft.extractionConnectionId ?? '' }} disabled={!draft.enabled || providerMissing} showConnection={false} onChange={({ model, reasoningEffort }) => { edited(); setDraft({ ...draft, extractionInference: { model, reasoningEffort } }) }} />
        {extractionNeedsProvider && providerMissing && <p className="settings-help error">{text.extractionRequiresProvider}</p>}
        <button type="button" className="button" disabled={!draft.enabled} onClick={() => { edited(); setDraft({ ...draft, backgroundExtraction: { ...draft.backgroundExtraction, paused: !draft.backgroundExtraction.paused } }) }}>{draft.backgroundExtraction.paused ? <PlayCircle size={15} /> : <PauseCircle size={15} />}{draft.backgroundExtraction.paused ? text.resumeExtraction : text.pauseExtraction}</button>
      </div>

      <div className="dialog-actions">{saved && <span role="status">{text.saved}</span>}<button type="button" className="button primary" disabled={saving || (extractionNeedsProvider && providerMissing)} onClick={() => void save()}>{saving ? text.saving : text.saveMemorySettings}</button></div>
    </section>
  )
}
