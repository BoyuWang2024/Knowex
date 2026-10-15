/** Memory activity panel reads derived job summaries and can retry or clear them without touching canonical facts directly. */
import { useEffect, useRef, useState } from 'react'
import type { MemoryActivityItem } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryActivityPanel({ refreshKey }: { refreshKey: number }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [items, setItems] = useState<MemoryActivityItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const loadSequence = useRef(0)
  const mounted = useRef(true)
  const pending = useRef(0)
  const load = async (): Promise<void> => {
    const sequence = ++loadSequence.current
    try {
      const next = await window.knowex.memory.listActivity()
      if (mounted.current && sequence === loadSequence.current) setItems(next)
    } catch (failure) {
      if (mounted.current && sequence === loadSequence.current) throw failure
    }
  }
  const perform = async (action: () => Promise<unknown>, message = ''): Promise<void> => {
    pending.current++
    setBusy(true); setError(''); setNotice('')
    try {
      await action()
      if (!mounted.current) return
      await load()
      if (mounted.current) setNotice(message)
    }
    catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure)) }
    finally { pending.current--; if (mounted.current) setBusy(pending.current > 0) }
  }
  // Shared and local refreshes keep the same rows mounted. Late loads cannot
  // replace a newer snapshot or update a closed workspace's activity panel.
  useEffect(() => {
    mounted.current = true
    void perform(async () => {})
    const unsubscribe = window.knowex.memory.onActivityChanged?.(() => { void perform(async () => {}) })
    return () => { mounted.current = false; loadSequence.current++; unsubscribe?.() }
  }, [refreshKey])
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
