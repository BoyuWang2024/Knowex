/** Cross-mode Memory Center; surfaces search, entities, backfill, activity, diagnostics, and read-only synthesis. */
import { Brain, Search, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useModalFocus } from '../../components/useModalFocus'
import type { MemoryRendererState } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MemoryActivityPanel } from './MemoryActivityPanel'
import { MemoryBackfillDialog } from './MemoryBackfillDialog'
import { MemoryDiagnostics } from './MemoryDiagnostics'
import { MemoryEntityPanel } from './MemoryEntityPanel'
import { MemoryOverview } from './MemoryOverview'
import { MemorySearchPanel } from './MemorySearchPanel'
import { MemorySynthesisPanel } from './MemorySynthesisPanel'
import { MEMORY_TEXT } from './memory-text'
import { MemorySourceNavigationContext } from './memory-navigation'
import type { MemorySourceLocator } from '@shared/domain/memory'

type Tab = 'overview' | 'search' | 'entities' | 'synthesize' | 'backfill' | 'activity' | 'diagnostics'

export function MemoryCenterDialog({ open, memory, documentId, onClose, onOpenSource }: { open: boolean; memory: MemoryRendererState; documentId?: string; onClose(): void; onOpenSource(source: MemorySourceLocator): Promise<void> }): React.JSX.Element | null {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [tab, setTab] = useState<Tab>('overview')
  const [refreshKey, setRefreshKey] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0 }, [tab])
  const dialogRef = useModalFocus(open, onClose)
  if (!open) return null
  const tabs: Array<[Tab, string]> = [['overview', text.overview], ['search', text.search], ['entities', text.entities], ['synthesize', text.synthesize], ['backfill', text.backfill], ['activity', text.activity], ['diagnostics', text.diagnostics]]
  return (
    <MemorySourceNavigationContext.Provider value={onOpenSource}>
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section ref={dialogRef} className="dialog memory-center" role="dialog" aria-modal="true" aria-labelledby="memory-center-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <h2 id="memory-center-title"><Brain size={19} /> {text.center}</h2>
          <div className={`memory-status ${memory.status.status}`}>{memory.loading ? text.loading : text[memory.status.status]}</div>
          <button type="button" className="icon-button" aria-label={text.close} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="memory-tabs" role="tablist" aria-label={text.center}>
          {tabs.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={tab === value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{label}</button>)}
        </div>
        <div ref={bodyRef} className="memory-center-body" tabIndex={0} role="region" aria-label={text[tab]}>
        {tab === 'overview' && <MemoryOverview memory={memory} />}
        {tab === 'search' && <MemorySearchPanel refreshKey={refreshKey} />}
        {tab === 'entities' && <MemoryEntityPanel refreshKey={refreshKey} />}
        {tab === 'synthesize' && <MemorySynthesisPanel documentId={documentId} />}
        {tab === 'backfill' && <MemoryBackfillDialog refreshKey={refreshKey} />}
        {tab === 'activity' && <MemoryActivityPanel />}
        {tab === 'diagnostics' && <MemoryDiagnostics refreshKey={refreshKey} />}
        </div>
        <div className="dialog-actions"><button type="button" className="button" onClick={() => setRefreshKey((value) => value + 1)}><Search size={15} />{text.refresh}</button><button type="button" className="button primary" onClick={() => setTab('synthesize')}><Sparkles size={15} />{text.synthesize}</button></div>
      </section>
    </div>
    </MemorySourceNavigationContext.Provider>
  )
}
