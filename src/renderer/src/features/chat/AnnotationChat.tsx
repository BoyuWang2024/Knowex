import { Bot, Send } from 'lucide-react'
import { useState } from 'react'
import type { ChatMessage, RegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  region: RegionRecord
  annotationContext: string
  conversation: ChatMessage[]
  onConversationChange(conversation: ChatMessage[]): void
  onAsk(region: RegionRecord, question: string, history: ChatMessage[], annotationContext: string): Promise<string>
}

export function AnnotationChat({ region, annotationContext, conversation, onConversationChange, onAsk }: Props): React.JSX.Element {
  const { t } = useI18n()
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)

  const ask = async (): Promise<void> => {
    if (!question.trim() || asking) return
    const prompt = question.trim()
    const user: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: prompt, createdAt: new Date().toISOString() }
    onConversationChange([...conversation, user])
    setQuestion('')
    setAsking(true)
    try {
      const answer = await onAsk(region, prompt, conversation, annotationContext)
      onConversationChange([...conversation, user, { id: crypto.randomUUID(), role: 'assistant', content: answer, createdAt: new Date().toISOString() }])
    } catch {
      onConversationChange(conversation)
    } finally {
      setAsking(false)
    }
  }

  return (
    <div className="chat-section">
      <div className="section-label"><Bot size={14} /> {t('region.chat')}</div>
      <div className="chat-messages">
        {conversation.length === 0 && <p className="empty-copy">{t('region.chatEmpty')}</p>}
        {conversation.map((message) => <div key={message.id} className={`chat-message ${message.role}`}><span>{message.role === 'user' ? t('region.you') : 'AI'}</span><p>{message.content}</p></div>)}
        {asking && <div className="chat-message assistant pending"><span>AI</span><p>{t('region.viewing')}</p></div>}
      </div>
      <div className="chat-input">
        <textarea rows={2} value={question} placeholder={t('region.questionPlaceholder')} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask() } }} />
        <button type="button" className="icon-button primary" disabled={!question.trim() || asking} onClick={() => void ask()}><Send size={16} /></button>
      </div>
    </div>
  )
}
