/** Memory diagnostics displays a redacted backend report and exposes only explicit derived-index rebuild. */
import { useEffect, useState } from 'react'
import type { MemoryDiagnosticsReport } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MEMORY_TEXT } from './memory-text'

export function MemoryDiagnostics(): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [report, setReport] = useState<MemoryDiagnosticsReport>()
  useEffect(() => { void window.knowex.memory.diagnostics().then(setReport) }, [])
  if (!report) return <p className="empty-copy">{text.loadingDiagnostics}</p>
  return (
    <div className="memory-panel">
      <p role="status">{text.diagnosticsRedacted.replace('{redacted}', String(report.redacted))}</p>
      <pre>{JSON.stringify(report, null, 2)}</pre>
      <button type="button" onClick={() => void window.knowex.memory.rebuildIndex({ reason: 'manual_product_rebuild' })}>{text.rebuild}</button>
    </div>
  )
}
