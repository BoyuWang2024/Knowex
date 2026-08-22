/** Memory backfill UI keeps preview read-only until the user explicitly starts queue creation. */
import { useState } from 'react'
import type { MemoryBackfillPreview, MemoryBackfillRun } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryBackfillDialog(): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [preview, setPreview] = useState<MemoryBackfillPreview>()
  const [run, setRun] = useState<MemoryBackfillRun>()
  return (
    <div className="memory-panel">
      <p>{text.previewBackfillHint}</p>
      <div className="memory-inline-actions">
        <button type="button" onClick={() => void window.knowex.memory.previewBackfill({ limit: 200 }).then(setPreview)}>{text.preview}</button>
        <button type="button" disabled={!preview} onClick={() => preview && void window.knowex.memory.startBackfill({ previewId: preview.id, limit: 200 }).then(setRun)}>{text.start}</button>
        <button type="button" onClick={() => void window.knowex.memory.pauseBackfill().then(setRun)}>{text.pause}</button>
        <button type="button" onClick={() => void window.knowex.memory.cancelBackfill().then(setRun)}>{text.cancel}</button>
      </div>
      {preview && <pre>{JSON.stringify(preview.counts, null, 2)}</pre>}
      {run && <p role="status">{text[run.state] ?? run.state}: {run.queued} {text.queuedLower}, {run.skipped} {text.skipped}</p>}
    </div>
  )
}
