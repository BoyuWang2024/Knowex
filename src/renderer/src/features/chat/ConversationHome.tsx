/** Evidence-scoped Q&A landing page. RegionPanel owns selection and persistence;
 * this view only resumes saved conversations or selects evidence, never sends AI requests. */
import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import type { RegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  regions: RegionRecord[]
  titleFor(region: RegionRecord): string
  onSelect(region: RegionRecord): void
  onReturnSource?(): void
}

export function ConversationHome({ regions, titleFor, onSelect, onReturnSource }: Props): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const [evidenceId, setEvidenceId] = useState('')
  const selected = regions.find(region => region.note.id === evidenceId)
  const conversations = regions.filter(region => region.note.conversation.length > 0)
    .sort((a, b) => (b.note.conversation.at(-1)?.createdAt ?? '').localeCompare(a.note.conversation.at(-1)?.createdAt ?? ''))
  return <div className="region-panel conversation-home">
    <div className="panel-heading"><h2>{en ? 'Q&A' : '问答'}</h2></div>
    {regions.length > 0 ? <div className="conversation-start">
      <label className="field"><span>{en ? 'Ask about evidence' : '选择原文证据提问'}</span>
        <select value={selected?.note.id ?? ''} onChange={event => setEvidenceId(event.target.value)}>
          <option value="">{en ? 'Select a screenshot or annotation' : '选择截图或批注'}</option>
          {regions.map(region => <option key={region.note.id} value={region.note.id}>{titleFor(region)} · P{region.asset.anchor.pageOrSlide}</option>)}
        </select>
      </label>
      <button type="button" className="button primary" disabled={!selected} onClick={() => { if (selected) onSelect(selected) }}>{en ? 'Open chat' : '进入问答'}</button>
    </div> : <div className="right-empty"><MessageSquare size={26} /><h3>{en ? 'Select source evidence first' : '先选择原文证据'}</h3><button type="button" className="button" onClick={onReturnSource}>{en ? 'Go to reader' : '前往阅读'}</button></div>}
    <h3>{en ? 'Recent conversations' : '最近对话'}</h3>
    {conversations.length === 0 ? <p className="empty-copy">{en ? 'No conversations yet' : '暂无对话'}</p> : <div className="saved-region-list">
      {conversations.map(region => {
        const question = [...region.note.conversation].reverse().find(message => message.role === 'user')
        const last = region.note.conversation.at(-1)
        return <button type="button" className="saved-region-card" key={region.note.id} onClick={() => onSelect(region)}>
          <MessageSquare size={22} aria-hidden="true" />
          <span className="saved-region-card-body"><strong>{question?.content || titleFor(region)}</strong><small>{titleFor(region)} · P{region.asset.anchor.pageOrSlide}</small><span className="saved-region-annotation">{last?.role === 'assistant' ? last.content : (en ? 'Continue conversation' : '继续提问')}</span></span>
        </button>
      })}
    </div>}
  </div>
}
