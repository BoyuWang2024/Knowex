import { BookOpen, FileText, FolderClock } from 'lucide-react'
import type { DocumentRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  documents: DocumentRecord[]
  activeDocumentId?: string
  onOpen(documentId: string): void
  onOpenZotero(): void
}

export function LibraryPanel({ documents, activeDocumentId, onOpen, onOpenZotero }: Props): React.JSX.Element {
  const { t, language } = useI18n()
  return (
    <div className="sidebar-content">
      <div className="panel-heading"><h2>{t('library.title')}</h2></div>
      <button type="button" className="source-action" onClick={onOpenZotero}><BookOpen size={17} /><span><strong>{t('library.zotero')}</strong><small>{t('library.zoteroHint')}</small></span></button>
      <div className="section-label"><FolderClock size={14} /> {t('library.recent')}</div>
      <div className="document-list">
        {documents.length === 0 && <p className="empty-copy">{t('library.empty')}</p>}
        {documents.map((document) => (
          <button type="button" key={document.id} className={`document-item ${document.id === activeDocumentId ? 'active' : ''}`} onClick={() => onOpen(document.id)}>
            <FileText size={16} />
            <span><strong>{document.title}</strong><small>{document.source === 'zotero' ? 'Zotero' : document.kind.toUpperCase()} · {new Date(document.openedAt).toLocaleDateString(language)}</small></span>
          </button>
        ))}
      </div>
    </div>
  )
}
