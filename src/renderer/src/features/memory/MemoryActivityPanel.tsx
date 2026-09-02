/** Memory activity panel reads derived job summaries and can retry or clear them without touching canonical facts directly. */
import { useEffect, useState } from 'react'
import type { MemoryActivityItem } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryActivityPanel(): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [items, setItems] = useState<MemoryActivityItem[]>([])
  const load = async (): Promise<void> => setItems(await window.knowex.memory.listActivity())
  useEffect(() => { void load() }, [])
  return (
    <div className="memory-panel">
      <div className="memory-inline-actions"><button type="button" onClick={() => void load()}>{text.refresh}</button><button type="button" onClick={() => void window.knowex.memory.clearActivity().then(load)}>{text.clear}</button></div>
      {items.length === 0 && <p className="empty-copy">{text.noActivity}</p>}
      {items.map((item) => {
        const state = String(item.metadata.state ?? item.kind)
        return <div className="memory-activity-row" key={item.id}><strong>{item.reasonCode}</strong><span>{text[state] ?? state}</span><button type="button" onClick={() => void window.knowex.memory.retryActivity(item.id).then(load)}>{text.retry}</button></div>
      })}
    </div>
  )
}
