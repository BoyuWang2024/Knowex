/** Explicit local rebuild with recoverable errors. Canonical Markdown is never
 * changed here; a failed rebuild leaves the previous derived generation intact. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MemoryDiagnosticsReport, MemoryRebuildResult } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryDiagnostics({ refreshKey = 0 }: { refreshKey?: number }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [report, setReport] = useState<MemoryDiagnosticsReport>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [rebuilding, setRebuilding] = useState(false)
  const [result, setResult] = useState<MemoryRebuildResult>()
  const generation = useRef(0)
  const mounted = useRef(false)
  const pendingRebuild = useRef(false)
  const load = useCallback(async () => {
    const request = ++generation.current
    setLoading(true); setError('')
    try {
      const next = await window.knowex.memory.diagnostics()
      if (mounted.current && request === generation.current) setReport(next)
    } catch (cause) {
      if (mounted.current && request === generation.current) setError(String(cause instanceof Error ? cause.message : cause))
    } finally {
      if (mounted.current && request === generation.current) setLoading(false)
    }
  }, [])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++ } }, [])
  useEffect(() => { void load() }, [refreshKey, load])
  const rebuild = async () => {
    if (pendingRebuild.current) return
    pendingRebuild.current = true; setRebuilding(true); setResult(undefined); setError('')
    try {
      const next = await window.knowex.memory.rebuildIndex({ reason: 'manual_product_rebuild' })
      if (mounted.current) { setResult(next); await load() }
    } catch (cause) {
      if (mounted.current) setError(String(cause instanceof Error ? cause.message : cause))
    } finally {
      pendingRebuild.current = false
      if (mounted.current) setRebuilding(false)
    }
  }
  return (
    <div className="memory-panel memory-diagnostics" aria-busy={loading || rebuilding}>
      <p className="memory-note">{text.rebuildHint}</p>
      {loading && <p role="status">{text.loadingDiagnostics}</p>}
      {error && <p role="alert">{error}</p>}
      {result && <div role={result.status === 'failed' ? 'alert' : 'status'}>
        <p>{result.status === 'failed' ? text.rebuildFailed : text.rebuildCompleted.replace('{count}', String(result.projectedFiles))}</p>
        {result.diagnostics.length > 0 && <ul>{result.diagnostics.map((diagnostic, index) => <li key={index}>{diagnostic.code === 'missing_file' ? text.rebuildMissing : diagnostic.message}</li>)}</ul>}
      </div>}
      <div className="memory-inline-actions">
        <button type="button" disabled={loading || rebuilding} onClick={() => void rebuild()}>{rebuilding ? text.rebuilding : text.rebuild}</button>
        {error && <button type="button" disabled={loading || rebuilding} onClick={() => void load()}>{text.retry}</button>}
      </div>
      {report && <><p>{text.diagnosticsRedacted.replace('{redacted}', String(report.redacted))}</p><pre>{JSON.stringify(report, null, 2)}</pre></>}
    </div>
  )
}
