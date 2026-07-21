import { ArrowLeft, CheckCircle2, ChevronRight, FileText, Highlighter, Image, MapPin, Pencil, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { annotationKind, type AnnotationColor, type ChatMessage, type RegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { AnnotationChat } from '../chat/AnnotationChat'

export interface RegionDraft {
  title: string
  annotation: string
  tags: string
  color: AnnotationColor
  conversation: ChatMessage[]
}

interface Props {
  regions: RegionRecord[]
  activeRegionId?: string
  busy: boolean
  onSelect(region: RegionRecord): void
  onCloseEditor(): void
  onSave(region: RegionRecord, draft: RegionDraft): Promise<void>
  onDelete(region: RegionRecord): Promise<void>
  onAsk(region: RegionRecord, question: string, history: ChatMessage[], annotationContext: string): Promise<string>
}

export function RegionPanel({ regions, activeRegionId, busy, onSelect, onCloseEditor, onSave, onDelete, onAsk }: Props): React.JSX.Element {
  const { t } = useI18n()
  const active = useMemo(() => regions.find((region) => region.note.id === activeRegionId), [regions, activeRegionId])
  const [draft, setDraft] = useState<RegionDraft>({ title: '', annotation: '', tags: '', color: 'yellow', conversation: [] })

  useEffect(() => {
    if (!active) return setDraft({ title: '', annotation: '', tags: '', color: 'yellow', conversation: [] })
    setDraft({
      title: active.note.title,
      annotation: active.note.annotation,
      tags: active.note.tags.join(', '),
      color: active.asset.color ?? 'yellow',
      conversation: active.note.conversation
    })
  }, [active?.note.id])

  const activeKind = active ? annotationKind(active) : undefined
  const titleFor = (region: RegionRecord): string => {
    if (region.note.title) return region.note.title
    const kind = annotationKind(region)
    return kind === 'highlight' ? t('region.highlight') : kind === 'underline' ? t('region.underline') : kind === 'note' ? t('region.note') : kind === 'zotero' ? t('region.zotero') : t('region.untitled')
  }

  return (
    <div className="region-panel">
      <div className="panel-heading"><h2>{t('region.title')}</h2><span className="count-badge">{regions.length}</span></div>
      {active && regions.length > 1 && (
        <div className="region-strip">
          {regions.map((region) => <button type="button" key={region.note.id} className={region.note.id === active?.note.id ? 'active' : ''} onClick={() => onSelect(region)}>P{region.asset.anchor.pageOrSlide}<ChevronRight size={13} /></button>)}
        </div>
      )}
      {!active && regions.length === 0 ? (
        <div className="right-empty"><div className="empty-illustration"><Image size={26} /></div><h3>{t('region.emptyTitle')}</h3><p>{t('region.emptyBody')}</p></div>
      ) : !active ? (
        <div className="saved-region-view">
          <div className="saved-region-summary"><CheckCircle2 size={17} /><div><strong>{t('region.savedCount', { count: regions.length })}</strong><span>{t('region.savedHint')}</span></div></div>
          <div className="saved-region-list">
            {regions.map((region) => (
              <button type="button" className="saved-region-card" key={region.note.id} onClick={() => onSelect(region)}>
                {annotationKind(region) === 'snapshot'
                  ? <img src={region.asset.previewDataUrl} alt={titleFor(region)} />
                  : <span className={`annotation-card-icon color-${region.asset.color ?? 'yellow'}`}>{annotationKind(region) === 'highlight' || annotationKind(region) === 'underline' ? <Highlighter size={22} /> : annotationKind(region) === 'zotero' ? <FileText size={22} /> : <MapPin size={22} />}</span>}
                <span className="saved-region-card-body">
                  <span className="saved-region-card-heading"><strong>{titleFor(region)}</strong><Pencil size={13} /></span>
                  <small>{t('common.page', { page: region.asset.anchor.pageOrSlide })} · {region.asset.id}</small>
                  {region.asset.selectedText && <span className="saved-region-annotation">{region.asset.selectedText}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="region-editor">
          <button type="button" className="editor-back" onClick={onCloseEditor}><ArrowLeft size={14} />{t('region.back')}</button>
          {activeKind === 'snapshot' && <img className="region-preview" src={active.asset.previewDataUrl} alt={t('region.previewAlt')} />}
          {(activeKind === 'highlight' || activeKind === 'underline') && <blockquote className={`highlight-evidence ${activeKind === 'underline' ? 'underline' : ''} color-${active.asset.color ?? 'yellow'}`}>{active.asset.selectedText}</blockquote>}
          {activeKind === 'zotero' && <div className="zotero-evidence"><span><FileText size={17} />{t('region.zoteroImported')}</span>{active.asset.selectedText && <blockquote>{active.asset.selectedText}</blockquote>}<small>{active.asset.externalKind} · {active.asset.externalKey}</small></div>}
          {activeKind === 'note' && <div className={`note-evidence color-${active.asset.color ?? 'yellow'}`}><MapPin size={18} />{t('region.pageNote')}</div>}
          <div className="region-source">{t('common.page', { page: active.asset.anchor.pageOrSlide })} · {active.asset.id}</div>
          <label className="field"><span>{t('region.titleField')}</span><input value={draft.title} placeholder={t('region.titlePlaceholder')} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
          <label className="field"><span>{t('region.annotation')}</span><textarea rows={4} value={draft.annotation} placeholder={t('region.annotationPlaceholder')} onChange={(event) => setDraft({ ...draft, annotation: event.target.value })} /></label>
          <label className="field"><span>{t('region.tags')}</span><input value={draft.tags} placeholder="experiment, method" onChange={(event) => setDraft({ ...draft, tags: event.target.value })} /></label>
          {activeKind !== 'snapshot' && <div className="field"><span>{t('region.color')}</span><div className="annotation-colors">{(['yellow', 'red', 'green', 'blue', 'purple', 'magenta', 'orange', 'gray'] as AnnotationColor[]).map((color) => <button type="button" key={color} className={`color-${color} ${draft.color === color ? 'active' : ''}`} aria-label={color} onClick={() => setDraft({ ...draft, color })} />)}</div></div>}
          <AnnotationChat region={active} annotationContext={draft.annotation} conversation={draft.conversation} onConversationChange={(conversation) => setDraft((value) => ({ ...value, conversation }))} onAsk={onAsk} />
          <div className="editor-actions">
            <button type="button" className="button danger-ghost" disabled={busy} onClick={() => void onDelete(active)}><Trash2 size={15} />{t('common.delete')}</button>
            <button type="button" className="button primary" disabled={busy} onClick={() => void onSave(active, draft)}><Save size={15} />{t('region.save')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
