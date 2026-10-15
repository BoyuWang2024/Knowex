/** Accessible open-document strip. Arrow/Home/End move and activate tabs;
 * separate close controls keep document selection and deletion unambiguous. */
import { FileText, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { DocumentRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

export function DocumentTabs({ documents, activeId, onSelect, onClose }: { documents: DocumentRecord[]; activeId?: string; onSelect(id: string): void; onClose(id: string): void }): React.JSX.Element | null {
  const { language } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { root.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [activeId])
  if (!documents.length) return null
  return <div className="document-tabs" role="tablist" aria-label={language === 'en-US' ? 'Open documents' : '已打开文献'} ref={root}>
    {documents.map((document, index) => <div className="document-tab" role="presentation" key={document.id} data-active={activeId === document.id}>
      <button type="button" role="tab" aria-selected={activeId === document.id} tabIndex={activeId === document.id || (!activeId && index === 0) ? 0 : -1} title={document.sourcePath ?? document.title} onClick={() => onSelect(document.id)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % documents.length : event.key === 'ArrowLeft' ? (index + documents.length - 1) % documents.length : event.key === 'Home' ? 0 : event.key === 'End' ? documents.length - 1 : undefined
        if (next !== undefined) { event.preventDefault(); (root.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next])?.focus(); onSelect(documents[next].id) }
        if (event.key === 'Delete') { event.preventDefault(); onClose(document.id) }
      }}><FileText size={14} /><span>{document.title}</span></button>
      <button type="button" className="document-tab-close" aria-label={language === 'en-US' ? `Close tab: ${document.title}` : `关闭标签：${document.title}`} title={language === 'en-US' ? 'Close tab (keeps notes)' : '关闭标签（保留笔记）'} onClick={() => onClose(document.id)}><X size={14} /></button>
    </div>)}
  </div>
}
