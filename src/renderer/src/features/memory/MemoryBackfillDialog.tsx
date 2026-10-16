/** Batch controls read persisted state. Preview never starts extraction;
 * background reads cannot block user actions, erase errors, or replace newer results. */
import { useEffect, useRef, useState } from 'react'
import type { MemoryBackfillPreview, MemoryBackfillRun } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryBackfillDialog({ refreshKey = 0 }: { refreshKey?: number }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [preview, setPreview] = useState<MemoryBackfillPreview>()
  const [run, setRun] = useState<MemoryBackfillRun>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const busyRef = useRef(false)
  const revision = useRef(0)
  const mounted = useRef(true)

  const perform = async (action: () => Promise<void>): Promise<void> => {
    if (busyRef.current) return
    busyRef.current = true; revision.current += 1; setBusy(true); setError('')
    try { await action() }
    catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : String(failure)) }
    finally { busyRef.current = false; if (mounted.current) setBusy(false) }
  }
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; revision.current += 1 }
  }, [])
  useEffect(() => {
    if (busyRef.current) return
    const request = ++revision.current
    let disposed = false
    // Notifications are reads, not operations: they must never take the action
    // lock or clear a failure that tells the user how to recover.
    void window.knowex.memory.getBackfillStatus().then(current => {
      if (!disposed && mounted.current && request === revision.current) setRun(current)
    }).catch(failure => {
      if (!disposed && mounted.current && request === revision.current) setError(current => current || (failure instanceof Error ? failure.message : String(failure)))
    })
    return () => { disposed = true }
  }, [refreshKey])

  useEffect(() => {
    if (run?.state !== 'running') return
    let disposed = false
    let pending = false
    const timer = setInterval(async () => {
      if (busyRef.current || pending) return
      pending = true
      const currentRevision = revision.current
      try {
        const current = await window.knowex.memory.getBackfillStatus()
        if (!disposed && currentRevision === revision.current) setRun(current)
      } catch (failure) {
        if (!disposed && currentRevision === revision.current) setError(current => current || (failure instanceof Error ? failure.message : String(failure)))
      } finally { pending = false }
    }, 1500)
    return () => { disposed = true; clearInterval(timer) }
  }, [run?.state])

  const active = run?.state === 'running' || run?.state === 'paused'
  const eligible = preview?.items.some(item => item.eligible)
  return (
    <div className="memory-panel memory-backfill-panel" aria-busy={busy}>
      <p>{text.previewBackfillHint}</p>
      <p className="settings-help">{text.backfillControlHint}</p>
      <div className="memory-inline-actions">
        <button type="button" disabled={busy || active} onClick={() => void perform(async () => setPreview(await window.knowex.memory.previewBackfill({ limit: 200 })))}>{text.preview}</button>
        <button type="button" disabled={busy || active || !eligible} onClick={() => void perform(async () => {
          const id = preview!.id; setPreview(undefined)
          setRun(await window.knowex.memory.startBackfill({ previewId: id }))
        })}>{text.start}</button>
        <button type="button" disabled={busy || run?.state !== 'running'} onClick={() => void perform(async () => setRun(await window.knowex.memory.pauseBackfill(run!.id)))}>{text.pause}</button>
        <button type="button" disabled={busy || run?.state !== 'paused'} onClick={() => void perform(async () => setRun(await window.knowex.memory.resumeBackfill(run!.id)))}>{text.resumeBackfill}</button>
        <button type="button" disabled={busy || !active} onClick={() => void perform(async () => setRun(await window.knowex.memory.cancelBackfill(run!.id)))}>{text.cancel}</button>
      </div>
      {error && <p role="alert" className="settings-help error">{error}</p>}
      {preview && <dl className="memory-backfill-counts">{Object.entries(preview.counts).map(([reason, count]) => <div key={reason}><dt>{text[reason] ?? reason}</dt><dd>{count}</dd></div>)}</dl>}
      {run && run.state !== 'idle' && <div role="status">
        <p>{text[run.state]} · {run.queued} {text.queuedLower} · {run.skipped} {text.skipped}</p>
        {run.counts && <p>{Object.entries(run.counts).map(([state, count]) => `${text[state] ?? state}: ${count}`).join(' · ')}</p>}
      </div>}
    </div>
  )
}
