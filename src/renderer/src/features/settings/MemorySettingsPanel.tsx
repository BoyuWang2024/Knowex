/** Memory settings pane for the 0.7 settings shell; it saves only through the typed Memory preload API and never exposes raw files or indexes. */
import { PauseCircle, PlayCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AIConnectionPublic } from '@shared/domain/models'
import type { MemorySettings } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from '../memory/memory-text'

export function MemorySettingsPanel({ settings, connections, onSaved, onError }: { settings: MemorySettings; connections: AIConnectionPublic[]; onSaved(settings: MemorySettings): void; onError(error: unknown): void }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [draft, setDraft] = useState(settings)
  const [saving, setSaving] = useState(false)

  useEffect(() => setDraft(settings), [settings])

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      const saved = await window.knowex.memory.saveSettings(draft)
      setDraft(saved)
      onSaved(saved)
    } catch (error) {
      onError(error)
    } finally {
      setSaving(false)
    }
  }

  // Extraction can run only when the user has both opted in and selected a configured AI connection.
  const extractionNeedsProvider = draft.backgroundExtraction.enabled || draft.backgroundExtraction.annotations || draft.backgroundExtraction.savedConversations || draft.backgroundExtraction.zoteroImports
  const configuredConnections = connections.filter((connection) => connection.configured)

  return (
    <section className="memory-settings-panel" aria-label={text.center}>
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
        <label className="field settings-control"><span>{text.provider}</span><select value={draft.extractionConnectionId ?? ''} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, extractionConnectionId: event.target.value || undefined })}><option value="">{text.selectConfiguredProvider}</option>{configuredConnections.map((connection) => <option key={connection.id} value={connection.id}>{connection.name}</option>)}</select></label>
        {extractionNeedsProvider && !draft.extractionConnectionId && <p className="settings-help error">{text.extractionRequiresProvider}</p>}
        <button type="button" className="button" disabled={!draft.enabled} onClick={() => setDraft({ ...draft, backgroundExtraction: { ...draft.backgroundExtraction, paused: !draft.backgroundExtraction.paused } })}>{draft.backgroundExtraction.paused ? <PlayCircle size={15} /> : <PauseCircle size={15} />}{draft.backgroundExtraction.paused ? text.resumeExtraction : text.pauseExtraction}</button>
      </div>

      <div className="dialog-actions"><button type="button" className="button primary" disabled={saving || (extractionNeedsProvider && !draft.extractionConnectionId)} onClick={() => void save()}>{saving ? text.saving : text.saveMemorySettings}</button></div>
    </section>
  )
}
