/**
 * Owns annotation browsing, autosave, trash, and the layered note/Exa/AI workspace.
 * Persistence and AI behavior remain in App session callbacks; the panel keeps
 * drafts isolated and exposes visible plus contextual actions for each record.
 */
import { ArrowLeft, BookOpen, Bot, Brain, ChevronRight, FileText, Highlighter, Image, MapPin, NotebookPen, Pencil, RotateCcw, Save, Trash2, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { annotationKind, type AITransport, type AnnotationColor, type ChatMessage, type RegionRecord, type TrashedRegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { ContextActionMenu } from '../../components/ContextActionMenu'
import { ConversationHome } from '../chat/ConversationHome'
import { AnnotationChat, type TransientChatImage } from '../chat/AnnotationChat'
import { RememberDialog } from '../memory/RememberDialog'
import { MEMORY_TEXT } from '../memory/memory-text'
import type { AnnotationToolRequest } from '../research/evidence-workflow'
import { ResearchSearchPanel } from '../research/ResearchSearchPanel'
import { EvidenceImage } from '../../components/EvidenceImage'
import { findNotes, frequentTags, parseTags, parseSuggestedTags, TAG_SUGGESTION_PROMPT } from './note-discovery'
import { AnnotationToolAccordion } from './AnnotationToolAccordion'
import { ImageOcrPanel } from '../ai/ImageOcrPanel'
import { AIModelControls } from '../ai/AIModelControls'
import { useAIInference } from '../ai/useAIInference'
import type { AIInferenceOptions } from '@shared/domain/ai-inference'


export interface RegionDraft {
  title: string
  annotation: string
  tags: string
  color: AnnotationColor
  conversation: ChatMessage[]
}

export interface SaveRegionOptions {
  closeEditor?: boolean
  silent?: boolean
}

interface Props {
  beforeLeave?: RefObject<(() => Promise<void>) | undefined>
  draftScope?: string
  onConfigureAI(): void
  section?: 'notes' | 'exa' | 'ai'
  onReturnSource?(): void
  aiLabel?: string
  regions: RegionRecord[]
  trash: TrashedRegionRecord[]
  transientImages: TransientChatImage[]
  activeRegionId?: string
  toolRequest?: AnnotationToolRequest
  busy: boolean
  memoryEnabled: boolean
  aiTransport?: AITransport
  onSelect(region: RegionRecord): void
  onCloseEditor(): void
  onConfigureExa(): void
  onSave(region: RegionRecord, draft: RegionDraft, options?: SaveRegionOptions): Promise<void>
  onDelete(region: RegionRecord): Promise<void>
  onRestore(entry: TrashedRegionRecord): Promise<boolean>
  onPurge(entry: TrashedRegionRecord): Promise<void>
  onRemoveTransientImage(id: string): void
  onAsk(region: RegionRecord, question: string, history: ChatMessage[], annotationContext: string, includeRegionImage: boolean, imageDataUrls: string[], requestId: string, inference?: AIInferenceOptions): Promise<string>
  onCancelAsk(requestId: string): Promise<void>
  onMemoryChanged(): void
  onMemoryError(error: unknown): void
}

export function RegionPanel({ beforeLeave, draftScope, onConfigureAI, section, onReturnSource, aiLabel, regions, trash, transientImages, activeRegionId, toolRequest, busy, memoryEnabled, aiTransport, onSelect, onCloseEditor, onConfigureExa, onSave, onDelete, onRestore, onPurge, onRemoveTransientImage, onAsk, onCancelAsk, onMemoryChanged, onMemoryError }: Props): React.JSX.Element {
  const { t, language } = useI18n()
  const memoryText = MEMORY_TEXT[language]
  const active = useMemo(() => regions.find((region) => region.note.id === activeRegionId), [regions, activeRegionId])
  const inference = useAIInference(`note:${draftScope}:${active?.note.id ?? 'none'}`)
  const [draft, setDraft] = useState<RegionDraft>({ title: '', annotation: '', tags: '', color: 'yellow', conversation: [] })
  const [query, setQuery] = useState('')
  const matches = useMemo(() => findNotes(regions, query), [regions, query])
  const popularTags = useMemo(() => frequentTags(regions), [regions])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [tagStatus, setTagStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const tagRequest = useRef<string | undefined>(undefined)
  const [trashOpen, setTrashOpen] = useState(false)
  const [rememberOpen, setRememberOpen] = useState(false)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; region: RegionRecord }>()
  const [openSection, setOpenSection] = useState<'notes' | 'exa' | 'ai' | null>('notes')
  const editRef = useRef<{ region: RegionRecord; draft: RegionDraft; saved: string } | undefined>(undefined)
  const regionsRef = useRef(regions)
  regionsRef.current = regions

  const saveRef = useRef(onSave)
  saveRef.current = onSave
  const savePending = async (propagate = false): Promise<void> => {
    const editing = editRef.current
    if (!editing) return
    // A confirmed deletion already saved its draft before moving it to Trash;
    // unmount/selection effects must not try to resurrect the removed record.
    if (!regionsRef.current.some(region => region.note.id === editing.region.note.id)) return
    const snapshot = serializeDraft(editing.draft)
    if (snapshot === editing.saved) return
    try { await saveRef.current(editing.region, editing.draft, { closeEditor: false, silent: true }); editing.saved = snapshot }
    catch (error) { if (propagate) throw error; onMemoryError(error) }
  }
  useEffect(() => {
    if (!beforeLeave) return
    const flush = () => savePending(true)
    beforeLeave.current = flush
    return () => { if (beforeLeave.current === flush) beforeLeave.current = undefined }
  })

  const updateDraft = (change: (current: RegionDraft) => RegionDraft): void => {
    setDraft((current) => {
      const next = change(current)
      if (editRef.current) editRef.current.draft = next
      return next
    })
  }

  useEffect(() => {
    savePending()
    const next: RegionDraft = active ? {
      title: active.note.title,
      annotation: active.note.annotation,
      tags: active.note.tags.join(', '),
      color: active.asset.color ?? 'yellow',
      conversation: active.note.conversation
    } : { title: '', annotation: '', tags: '', color: 'yellow', conversation: [] }
    // Invalidate late AI responses when changing evidence; drafts remain authoritative.
    if (tagRequest.current) void onCancelAsk(tagRequest.current)
    tagRequest.current = undefined
    setSuggestions([])
    setTagStatus('idle')
    setDraft(next)
    setOpenSection('notes')
    editRef.current = active ? { region: active, draft: next, saved: serializeDraft(next) } : undefined
  }, [active?.note.id])

  useEffect(() => {
    if (active && toolRequest?.regionId === active.note.id) setOpenSection(toolRequest.tool)
  }, [active?.note.id, toolRequest?.requestId])

  useEffect(() => () => { void savePending() }, [])
  useEffect(() => { const timer = window.setTimeout(savePending, 800); return () => window.clearTimeout(timer) }, [draft])

  useEffect(() => { if (section) setOpenSection(section); setTrashOpen(false) }, [section, active?.note.id])

  /** Append original Markdown to the selected draft and persist before the chat
   * reports success. Rejections propagate to its existing error notification. */
  const saveExcerpt = async (message: ChatMessage): Promise<void> => {
    const editing = editRef.current
    if (!active || !editing || editing.region.note.id !== active.note.id) {
      throw new Error(language === 'en-US' ? 'Select the note again.' : '请重新选择笔记。')
    }
    const next = { ...editing.draft, annotation: editing.draft.annotation + `\n\n[AI ${message.id}]\n${message.content}` }
    editing.draft = next
    setDraft(next)
    const snapshot = serializeDraft(next)
    await onSave(active, next, { closeEditor: false, silent: true })
    editing.saved = snapshot
  }

  const suggestTags = async (): Promise<void> => {
    if (!active || tagRequest.current) return
    const requestId = crypto.randomUUID()
    tagRequest.current = requestId
    setTagStatus('loading')
    setSuggestions([])
    try {
      const answer = await onAsk(active, TAG_SUGGESTION_PROMPT, [], `标题：${draft.title}\n批注：${draft.annotation}`, annotationKind(active) === 'snapshot', [], requestId, inference.snapshot())
      if (tagRequest.current !== requestId) return
      const tags = parseSuggestedTags(answer)
      if (!tags.length) throw new Error('Empty suggestions')
      setSuggestions(tags)
      setTagStatus('ready')
    } catch { if (tagRequest.current === requestId) setTagStatus('error') }
    finally { if (tagRequest.current === requestId) tagRequest.current = undefined }
  }

  useEffect(() => () => { if (tagRequest.current) void onCancelAsk(tagRequest.current) }, [])

  const activeKind = active ? annotationKind(active) : undefined
  const exaContext = active?.asset.selectedText || [draft.title, draft.annotation].filter((value) => value.trim()).join('\n')
  const titleFor = (region: RegionRecord): string => {
    if (region.note.title) return region.note.title
    const kind = annotationKind(region)
    return kind === 'highlight' ? t('region.highlight') : kind === 'underline' ? t('region.underline') : kind === 'note' ? t('region.note') : kind === 'zotero' ? t('region.zotero') : t('region.untitled')
  }

  if (section === 'ai' && !active) return <ConversationHome regions={regions} titleFor={titleFor} onSelect={onSelect} onReturnSource={onReturnSource} />

  if (section === 'exa' && !active) return <div className="region-panel"><ResearchSearchPanel onConfigure={onConfigureExa} onConfigureAI={onConfigureAI} /></div>

  return (
    <div className="region-panel">
      <div className="panel-heading"><h2>{trashOpen ? t('region.trash') : t('region.title')}</h2><div className="panel-heading-actions"><button type="button" className={`trash-toggle ${trashOpen ? 'active' : ''}`} title={t('region.trash')} onClick={() => { savePending(); setTrashOpen((value) => !value) }}><Trash2 size={14} /><span>{trash.length}</span></button><span className="count-badge">{trashOpen ? trash.length : regions.length}</span></div></div>
      {!trashOpen && section !== 'ai' && <div className="note-discovery">
        <label className="field"><span>{language === 'en-US' ? 'Search notes in this document' : '搜索当前文档笔记'}</span><input type="search" value={query} placeholder={language === 'en-US' ? 'Title, annotation, keyword or source text' : '标题、批注、关键字或原文'} onChange={event => { setQuery(event.target.value); if (active) onCloseEditor() }} /></label>
        <div className="note-tag-list" aria-label={language === 'en-US' ? 'Frequent tags' : '常用标签'}>{popularTags.map(({ tag, count }) => <button type="button" className="button" key={tag} onClick={() => { setQuery(tag); onCloseEditor() }}>{tag} · {count}</button>)}</div>
        {query && <p role="status">{language === 'en-US' ? `${matches.length} matching notes` : `找到 ${matches.length} 条笔记`} <button type="button" className="button" onClick={() => setQuery('')}>{language === 'en-US' ? 'Clear' : '清除'}</button></p>}
      </div>}
      {trashOpen ? (
        <div className="trash-list">
          <p className="empty-copy">{t('region.trashHint')}</p>
          {trash.length === 0 && <div className="right-empty"><div className="empty-illustration"><Trash2 size={26} /></div><h3>{t('region.trashEmpty')}</h3></div>}
          {trash.map((entry) => <div className="trash-card" key={entry.region.note.id}><div><strong>{titleFor(entry.region)}</strong><small>{t('common.page', { page: entry.region.asset.anchor.pageOrSlide })} · {new Date(entry.deletedAt).toLocaleDateString()}</small>{entry.purgePending && <p className="trash-cleanup-status">{t('trash.cleanupPending')}</p>}</div><button type="button" className="icon-button" disabled={busy || entry.purgePending} title={t('region.restore')} onClick={() => void onRestore(entry).then(restored => { if (restored) setTrashOpen(false) })}><RotateCcw size={15} /></button><button type="button" className="icon-button danger-ghost" disabled={busy} title={t(entry.purgePending ? 'trash.retryCleanup' : 'region.purge')} onClick={() => { if (entry.purgePending || window.confirm(t('region.purgeConfirm'))) void onPurge(entry) }}><XCircle size={15} /></button></div>)}
        </div>
      ) : <>
      {active && regions.length > 1 && (
        <div className="region-strip">
          {regions.map((region) => <button type="button" key={region.note.id} className={region.note.id === active?.note.id ? 'active' : ''} onClick={() => onSelect(region)}>P{region.asset.anchor.pageOrSlide}<ChevronRight size={13} /></button>)}
        </div>
      )}
      {!active && regions.length === 0 ? (
        <div className="right-empty"><div className="empty-illustration"><Image size={26} /></div><h3>{t('region.emptyTitle')}</h3><p>{t('region.emptyBody')}</p></div>
      ) : !active ? (
        <div className="saved-region-view">
          <div className="saved-region-list">
            {matches.map((region) => (
              <button type="button" className="saved-region-card" key={region.note.id} onClick={() => onSelect(region)} onContextMenu={(event) => { event.preventDefault(); setContextMenu({ x: event.clientX, y: event.clientY, region }) }}>
                {annotationKind(region) === 'snapshot' && region.asset.previewDataUrl
                  ? <img src={region.asset.previewDataUrl} alt={titleFor(region)} />
                  : <span className={`annotation-card-icon color-${region.asset.color ?? 'yellow'}`}>{annotationKind(region) === 'highlight' || annotationKind(region) === 'underline' ? <Highlighter size={22} /> : annotationKind(region) === 'zotero' ? <FileText size={22} /> : <MapPin size={22} />}</span>}
                <span className="saved-region-card-body">
                  <span className="saved-region-card-heading"><strong>{titleFor(region)}</strong><Pencil size={13} /></span>
                  <small>{t('common.page', { page: region.asset.anchor.pageOrSlide })}</small>
                  <span className="saved-region-annotation">{region.note.annotation}</span>
                  <span className="saved-region-annotation">{region.note.tags.join(' · ')}</span>
                  {region.asset.previewUnavailable && <span className="saved-region-annotation">{t('region.previewMissing')}</span>}
                  {region.asset.selectedText && <span className="saved-region-annotation">{region.asset.selectedText}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="region-editor">
          <AIModelControls connections={inference.connections} value={inference.value} onChange={inference.setValue} disabled={tagStatus === 'loading'} />
          {inference.error && <p className="inline-error" role="alert">{inference.error}</p>}
          <button type="button" className="editor-back" onClick={onCloseEditor}><ArrowLeft size={14} />{section === 'ai' ? (language === 'en-US' ? 'Back to conversations' : '返回对话列表') : t('region.back')}</button>
          <details className="source-context" open={openSection === 'notes'}><summary>{language === 'en-US' ? 'Source' : '原文依据'} · {titleFor(active)} · P{active.asset.anchor.pageOrSlide}</summary>
          {activeKind === 'snapshot' && active.asset.previewDataUrl && <EvidenceImage key={active.note.id} src={active.asset.previewDataUrl} alt={t('region.previewAlt')} />}
          {active.asset.previewUnavailable && <p role="status">{t('region.previewMissing')}</p>}
          {(activeKind === 'highlight' || activeKind === 'underline') && <blockquote className={`highlight-evidence ${activeKind === 'underline' ? 'underline' : ''} color-${active.asset.color ?? 'yellow'}`}>{active.asset.selectedText}</blockquote>}
          {activeKind === 'zotero' && <div className="zotero-evidence"><span><FileText size={17} />{t('region.zoteroImported')}</span>{active.asset.selectedText && <blockquote>{active.asset.selectedText}</blockquote>}</div>}
          {activeKind === 'note' && <div className={`note-evidence color-${active.asset.color ?? 'yellow'}`}><MapPin size={18} />{t('region.pageNote')}</div>}
          </details>
          <button type="button" className="button source-return" onClick={onReturnSource}>{language === 'en-US' ? 'Return to source' : '返回原文'}</button>
          <div className="annotation-tool-stack">
            <AnnotationToolAccordion title={t('region.learningNotes')} icon={<NotebookPen size={17} />} open={openSection === 'notes'} onToggle={() => setOpenSection((value) => value === 'notes' ? null : 'notes')}>
              <label className="field"><span>{t('region.titleField')}</span><input value={draft.title} placeholder={t('region.titlePlaceholder')} onChange={(event) => updateDraft((value) => ({ ...value, title: event.target.value }))} /></label>
              <label className="field"><span>{t('region.annotation')}</span><textarea rows={4} value={draft.annotation} placeholder={t('region.annotationPlaceholder')} onChange={(event) => updateDraft((value) => ({ ...value, annotation: event.target.value }))} /></label>
              {activeKind === 'snapshot' && active.asset.previewDataUrl && <ImageOcrPanel key={active.note.id} imageDataUrl={active.asset.previewDataUrl} onConfigure={onConfigureAI} applyLabel={language === 'en-US' ? 'Append to note' : '追加到笔记'} onApply={text => updateDraft(value => ({ ...value, annotation: [value.annotation, `### OCR\n\n${text}`].filter(Boolean).join('\n\n') }))} />}
              <label className="field"><span>{t('region.tags')}</span><input value={draft.tags} placeholder={language === 'en-US' ? 'Methods, experimental data' : '实验方法，实验数据'} onChange={(event) => updateDraft((value) => ({ ...value, tags: event.target.value }))} /></label>
              <div className="tag-suggestions" aria-busy={tagStatus === 'loading'}>
                <button type="button" className="button" disabled={tagStatus === 'loading' || !inference.connection} onClick={() => void suggestTags()}>{tagStatus === 'loading' ? (language === 'en-US' ? 'Generating…' : '生成中…') : (language === 'en-US' ? 'AI tag suggestions' : 'AI 推荐标签')}</button>
                <p className="composer-hint">{language === 'en-US' ? 'Sends title, notes and source to the current AI.' : '标题、批注和原文将发送至当前 AI。'}{!aiTransport && (language === 'en-US' ? ' Configure an AI connection in Settings first.' : '请先在设置中配置 AI 连接。')}</p>
                <span role="status" className="sr-only">{tagStatus === 'loading' ? (language === 'en-US' ? 'Generating tags' : '正在生成标签') : tagStatus === 'ready' ? (language === 'en-US' ? 'Tags ready' : '标签已生成') : ''}</span>
                {tagStatus === 'error' && <p role="alert">{language === 'en-US' ? 'Could not generate tags. Check the AI connection and retry.' : '标签生成失败，请检查 AI 连接后重试。'}</p>}
                <div className="note-tag-list">{suggestions.map(tag => <button type="button" className="button" key={tag} disabled={parseTags(draft.tags).some(value => value.toLocaleLowerCase() === tag.toLocaleLowerCase())} onClick={() => updateDraft(value => ({ ...value, tags: parseTags(`${value.tags},${tag}`).join(', ') }))}>{tag}</button>)}</div>
              </div>
              {activeKind !== 'snapshot' && <div className="field"><span>{t('region.color')}</span><div className="annotation-colors">{(['yellow', 'red', 'green', 'blue', 'purple', 'magenta', 'orange', 'gray'] as AnnotationColor[]).map((color) => <button type="button" key={color} className={`color-${color} ${draft.color === color ? 'active' : ''}`} aria-label={color} onClick={() => updateDraft((value) => ({ ...value, color }))} />)}</div></div>}
            </AnnotationToolAccordion>
            <AnnotationToolAccordion title={t('region.exaResearch')} icon={<BookOpen size={17} />} open={openSection === 'exa'} onToggle={() => setOpenSection((value) => value === 'exa' ? null : 'exa')}>
              <ResearchSearchPanel key={active.note.id} context={exaContext} compact onConfigure={onConfigureExa} onConfigureAI={onConfigureAI} />
            </AnnotationToolAccordion>
            <AnnotationToolAccordion title={t('region.aiResearch')} icon={<Bot size={17} />} open={openSection === 'ai'} onToggle={() => setOpenSection((value) => value === 'ai' ? null : 'ai')}>
              <AnnotationChat inference={inference.snapshot()} draftScope={draftScope} aiLabel={inference.connection?.name ?? aiLabel} key={active.note.id} onExcerpt={saveExcerpt} region={active} annotationContext={draft.annotation} conversation={draft.conversation} transientImages={transientImages} questionRequest={toolRequest?.regionId === active.note.id && toolRequest.tool === 'ai' ? { id: toolRequest.requestId, question: toolRequest.initialQuestion ?? '' } : undefined} aiTransport={inference.connection?.transport ?? aiTransport} onRemoveTransientImage={onRemoveTransientImage} onConversationChange={(conversation) => { const editing = editRef.current; const current = editing?.region.note.id === active.note.id; const next = { ...(current ? editing.draft : draft), conversation }; if (current) updateDraft(() => next); void onSave(active, next, { closeEditor: false, silent: true }).catch(onMemoryError) }} onAsk={onAsk} onCancelAsk={onCancelAsk} onError={onMemoryError} />
            </AnnotationToolAccordion>
          </div>
          {section !== 'ai' && <><details className="note-revisions"><summary>{language === 'en-US' ? 'Note revisions' : '笔记修订记录'}</summary>{active.note.revisions?.map((revision, index) => <article key={index}><strong>v{index + 1} · {revision.updatedAt}</strong><p>{revision.title}</p><pre>{revision.annotation}</pre></article>) ?? <p>{language === 'en-US' ? 'No earlier revisions' : '暂无旧版本'}</p>}</details>
          <div className="editor-actions">
            <button type="button" className="button" disabled={busy || !memoryEnabled} title={memoryEnabled ? memoryText.rememberThis : memoryText.consent} onClick={() => setRememberOpen(true)}><Brain size={15} />{memoryText.rememberThis}</button>
            <button type="button" className="button danger-ghost" disabled={busy} onClick={() => { void onDelete(active) }}><Trash2 size={15} />{t('common.delete')}</button>
            <button type="button" className="button primary" disabled={busy} onClick={() => { const editing = editRef.current; const snapshot = serializeDraft(draft); void onSave(active, draft).then(() => { if (editing) editing.saved = snapshot }).catch(onMemoryError) }}><Save size={15} />{t('region.save')}</button>
          </div>
          </>}
          <RememberDialog open={rememberOpen} initialClaim={draft.annotation || active.asset.selectedText || draft.title} documentId={active.asset.anchor.documentId} regionId={active.note.id} onClose={() => setRememberOpen(false)} onRemembered={onMemoryChanged} onError={onMemoryError} />
        </div>
      )}</>}
      {contextMenu && <ContextActionMenu x={contextMenu.x} y={contextMenu.y} label={t('region.quickActions')} onDismiss={() => setContextMenu(undefined)} items={[
        { id: 'open', label: t('region.open'), icon: <Pencil size={15} />, onSelect: () => onSelect(contextMenu.region) },
        { id: 'delete', label: t('common.delete'), icon: <Trash2 size={15} />, tone: 'danger', separatorBefore: true, disabled: busy, onSelect: () => void onDelete(contextMenu.region) }
      ]} />}
    </div>
  )
}

function serializeDraft(draft: RegionDraft): string {
  return JSON.stringify({ ...draft, title: draft.title.trim(), annotation: draft.annotation.trim(), tags: draft.tags.trim() })
}
