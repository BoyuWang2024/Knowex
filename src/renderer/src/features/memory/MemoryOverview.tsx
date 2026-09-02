/** Memory overview summarizes redacted state only, so it is safe in both Documents and Video modes. */
import type { MemoryRendererState } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryOverview({ memory }: { memory: MemoryRendererState }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  return (
    <div className="memory-overview">
      <div><strong>{text.status}</strong><span>{text[memory.status.status]}</span></div>
      <div><strong>{text.aiInjection}</strong><span>{memory.settings.injectIntoAI ? text.on : text.off}</span></div>
      <div><strong>{text.extraction}</strong><span>{memory.settings.backgroundExtraction.enabled && !memory.settings.backgroundExtraction.paused ? text.running : text.paused}</span></div>
      <div><strong>{text.queued}</strong><span>{memory.activitySummary.queued ?? 0}</span></div>
      {memory.unavailableReason && <p role="status">{memory.unavailableReason}</p>}
    </div>
  )
}
