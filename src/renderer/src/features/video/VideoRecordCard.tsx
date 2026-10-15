/** Video record editor. Drafts belong to the workspace session, while this card
 * owns only its pending save and retry receipt; editing never waits for disk IO. */
import { useEffect, useRef, useState } from 'react'
import { Check, Circle, Save, Star, XCircle } from 'lucide-react'
import type { VideoKnowledgeItem } from '@shared/domain/models'
import type { UpdateVideoKnowledgeInput } from '@shared/contracts/ipc'
import { formatTimestamp } from '@shared/video/transcript'
import { useI18n } from '../../i18n/I18nProvider'
import { ReadingAnswer } from '../chat/ReadingAnswer'

interface Props {
  item: VideoKnowledgeItem
  draft?: string
  onDraft(id: string, value: string): void
  onJump(seconds: number): void
  onUpdate(input: UpdateVideoKnowledgeInput): Promise<void>
}

export function VideoRecordCard({ item, draft, onDraft, onJump, onUpdate }: Props): React.JSX.Element {
  const { language } = useI18n()
  const text = TEXT[language]
  const understanding = draft ?? item.userUnderstanding ?? ''
  const dirty = understanding !== (item.userUnderstanding ?? '')
  const pending = useRef(false)
  const mounted = useRef(true)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<{ input: UpdateVideoKnowledgeInput; message: string }>()
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const save = async (input: UpdateVideoKnowledgeInput): Promise<void> => {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setFailure(undefined)
    try { await onUpdate(input) }
    catch (error) {
      if (mounted.current) setFailure({ input, message: error instanceof Error ? error.message : String(error) })
    } finally {
      pending.current = false
      if (mounted.current) setSaving(false)
    }
  }
  const statuses = [
    { key: 'unresolved', label: text.unresolved, Icon: Circle },
    { key: 'resolved', label: text.resolved, Icon: Check },
    { key: 'dismissed', label: text.dismissed, Icon: XCircle }
  ] as const

  return <div className="video-record-card">
    <button type="button" className="record-time" onClick={() => onJump(item.timestampSeconds)}>{formatTimestamp(item.timestampSeconds)}</button>
    <div className="record-status">
      <button type="button" title={text.important} aria-label={text.important} aria-pressed={item.important} disabled={saving} className={item.important ? 'active' : ''} onClick={() => void save({ id: item.id, important: !item.important })}><Star size={14} /></button>
      {statuses.map(({ key, label, Icon }) => <button key={key} type="button" title={label} aria-label={label} aria-pressed={item.status === key} disabled={saving} className={item.status === key ? 'active' : ''} onClick={() => void save({ id: item.id, status: key })}><Icon size={14} /></button>)}
    </div>
    <strong>{item.question}</strong>
    <ReadingAnswer content={item.answer ?? ''} />
    <label className="field"><span>{text.myUnderstanding}</span><textarea rows={3} maxLength={50000} value={understanding} onChange={event => onDraft(item.id, event.target.value)} /></label>
    <div className="editor-actions">
      <button type="button" className="button" disabled={saving || !dirty} onClick={() => void save({ id: item.id, userUnderstanding: understanding })}><Save size={14} />{text.save}</button>
      <span className="record-save-status" role="status">{saving ? text.saving : failure ? text.failed : dirty ? text.unsaved : text.saved}</span>
    </div>
    {failure && <div className="inline-error" role="alert">{failure.message}<button type="button" className="button" disabled={saving} onClick={() => void save({ ...failure.input, ...(failure.input.userUnderstanding !== undefined ? { userUnderstanding: understanding } : {}) })}>{text.retry}</button></div>}
  </div>
}

const TEXT = {
  'zh-CN': { important: '重要', unresolved: '未解决', resolved: '已解决', dismissed: '已忽略', myUnderstanding: '我的理解', save: '保存', saving: '正在保存…', saved: '已保存', unsaved: '未保存', failed: '保存失败', retry: '重试' },
  'en-US': { important: 'Important', unresolved: 'Unresolved', resolved: 'Resolved', dismissed: 'Dismissed', myUnderstanding: 'My Understanding', save: 'Save', saving: 'Saving…', saved: 'Saved', unsaved: 'Unsaved', failed: 'Save failed', retry: 'Retry' }
} as const
