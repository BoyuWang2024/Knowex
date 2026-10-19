/** Open-document navigation delegates selection, comparison and detachment to App.
 * Keyboard and drag actions share those callbacks; closing never deletes library data. */
import { useEffect, useRef } from 'react'
import { DOCUMENT_TAB_MIME } from './document-drag'
import { X, Columns2, ExternalLink } from 'lucide-react'
import type { DocumentRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

export function DocumentTabs({ documents, activeId, busy, onSelect, onClose, onCompare, onMove, onDetach }: { documents: DocumentRecord[]; activeId?: string; busy: boolean; onSelect(id: string): void; onClose(id: string): void; onCompare(id: string): void; onMove(id: string, targetId: string): void; onDetach(id: string, onlyIfOutside?: boolean): void }): React.JSX.Element | null {
  const { language } = useI18n()
  const en = language === 'en-US'
  const root = useRef<HTMLElement>(null)
  useEffect(() => { root.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [activeId])
  const cancelled = useRef(false)
  useEffect(() => { const cancel = (event: KeyboardEvent): void => { if (event.key === 'Escape') cancelled.current = true }; window.addEventListener('keydown', cancel, true); return () => window.removeEventListener('keydown', cancel, true) }, [])
  if (!documents.length) return null
  return <nav ref={root} role="tablist" className="document-tabs" aria-label={en ? 'Open documents' : '已打开的文献'}>
    {documents.map((doc, index) => <div key={doc.id} draggable={!busy}
      onDragOver={event => {
        if (busy || !event.dataTransfer.types.includes(DOCUMENT_TAB_MIME)) return
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'
      }}
      onDrop={event => {
        const id = event.dataTransfer.getData(DOCUMENT_TAB_MIME)
        if (busy || !id) return
        event.preventDefault(); event.stopPropagation(); onMove(id, doc.id)
      }}
      onDragStart={event => { cancelled.current = false; event.dataTransfer.setData(DOCUMENT_TAB_MIME, doc.id); event.dataTransfer.effectAllowed = 'copyMove' }} onDragEnd={event => {
        if (busy || cancelled.current || event.dataTransfer.dropEffect !== 'none') return
        const bounds = root.current?.getBoundingClientRect()
        // Unhandled drops outside the tab strip detach; accepted drops belong to their target.
        if (bounds && (event.clientX !== 0 || event.clientY !== 0)) {
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onDetach(doc.id)
        } else onDetach(doc.id, true)
      }} data-active={doc.id === activeId} className={`document-tab ${doc.id === activeId ? 'active' : ''}`}>
      <button type="button" draggable={!busy} disabled={busy} role="tab" aria-selected={doc.id === activeId} tabIndex={doc.id === activeId || (!activeId && index === 0) ? 0 : -1} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % documents.length : event.key === 'ArrowLeft' ? (index + documents.length - 1) % documents.length : event.key === 'Home' ? 0 : event.key === 'End' ? documents.length - 1 : undefined
        if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          const target = documents[index + (event.key === 'ArrowLeft' ? -1 : 1)]
          if (target) onMove(doc.id, target.id)
          return
        }
        if (next !== undefined) { event.preventDefault(); root.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus(); onSelect(documents[next].id) }
        if (event.key === 'Delete') { event.preventDefault(); onClose(doc.id) }
      }} title={`${doc.title} · ${en ? 'Drag to reorder or detach; Alt + arrows to reorder' : '拖动排序或独立窗口；Alt + 方向键排序'}`} onClick={() => onSelect(doc.id)}>{doc.title}</button>
      <button type="button" className="icon-button" draggable={false} onDragStart={event => { event.preventDefault(); event.stopPropagation() }} disabled={busy} title={en ? 'Read side by side' : '并排阅读'} aria-label={en ? 'Read side by side' : '并排阅读'} onClick={() => onCompare(doc.id)}><Columns2 size={14} /></button>
      <button type="button" className="icon-button" draggable={false} onDragStart={event => { event.preventDefault(); event.stopPropagation() }} disabled={busy} title={en ? 'Open separate window' : '打开独立窗口'} aria-label={en ? 'Open separate window' : '打开独立窗口'} onClick={() => onDetach(doc.id)}><ExternalLink size={14} /></button>
      <button type="button" className="icon-button" draggable={false} onDragStart={event => { event.preventDefault(); event.stopPropagation() }} disabled={busy} aria-label={`${en ? 'Close' : '关闭'} ${doc.title}`} onClick={() => onClose(doc.id)}><X size={14} /></button>
    </div>)}
  </nav>
}
