/** Memory activity panel reads derived job summaries and can retry or clear them without touching canonical facts directly. */
import { useEffect, useState } from 'react'
import type { MemoryActivityItem } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryActivityPanel(): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [items, setItems] = useState<MemoryActivityItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = async (): Promise<void> => setItems(await window.knowex.memory.listActivity())
  const perform = async (action: () => Promise<unknown>, message = ''): Promise<void> => {
    setBusy(true); setError(''); setNotice('')
    try { await action(); await load(); setNotice(message) }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)) }
    finally { setBusy(false) }
  }
  useEffect(() => { void perform(async () => {}) }, [])
  return (
    <div className="memory-panel">
      <p>{text.activityHint}</p>
      <div className="memory-inline-actions"><button type="button" disabled={busy} onClick={() => void perform(async () => {})}>{text.refresh}</button><button type="button" disabled={busy} onClick={() => void perform(() => window.knowex.memory.clearActivity())}>{text.clear}</button></div>
      {error && <p role="alert" className="settings-help error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {items.length === 0 && !busy && !error && <p className="empty-copy">{text.noActivity}</p>}
      {items.map((item) => {
        const state = String(item.metadata.state ?? item.kind)
        const retryable = ['failed', 'blocked', 'dead', 'cancelled'].includes(state)
        return <div className="memory-activity-row" key={item.id}>
          <strong>{text[item.reasonCode] ?? item.reasonCode}</strong><span>{text[state] ?? state} · {text.attempts}: {item.metadata.attempts}</span>
          <button type="button" disabled={busy || !retryable} onClick={() => void perform(() => window.knowex.memory.retryActivity(item.id), text.retryQueued)}>{text.retry}</button>
        </div>
      })}
    </div>
  )
}
