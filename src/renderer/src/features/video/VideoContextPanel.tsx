/** Video right panel; shows timestamp context, transcript, Ask UI, and persisted Video knowledge records. */
import { Bot, Check, Circle, Image, Save, Send, Star, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CapturedFrame, ChatMessage, TranscriptSegment, VideoKnowledgeItem, VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  video: VideoRecord | null
  timestampSeconds: number
  transcript: TranscriptSegment[]
  capturedFrame?: CapturedFrame
  knowledge: VideoKnowledgeItem[]
  busy: boolean
  onAsk(question: string, history: ChatMessage[], includeImage: boolean): Promise<string>
  onUpdateKnowledge(input: { id: string; userUnderstanding?: string; status?: VideoKnowledgeItem['status']; important?: boolean }): Promise<void>
  onJump(seconds: number): void
}

export function VideoContextPanel({ video, timestampSeconds, transcript, capturedFrame, knowledge, busy, onAsk, onUpdateKnowledge, onJump }: Props): React.JSX.Element {
  const { language } = useI18n()
  const text = VIDEO_CONTEXT_TEXT[language]
  const [tab, setTab] = useState<'context' | 'chat' | 'records'>('context')
  const [question, setQuestion] = useState('')
  const [conversation, setConversation] = useState<ChatMessage[]>([])
  const [asking, setAsking] = useState(false)
  const [includeImage, setIncludeImage] = useState(true)
  const currentVideoId = useRef<string | null>(null)

  useEffect(() => {
    currentVideoId.current = video?.videoId ?? null
    setConversation([])
    setQuestion('')
    setAsking(false)
  }, [video?.videoId])
  const transcriptText = useMemo(() => transcript.map((segment) => `${formatTimestamp(segment.startTimeSeconds)} ${segment.text}`).join('\n'), [transcript])

  const ask = async (): Promise<void> => {
    const requestVideoId = video?.videoId
    if (!requestVideoId || !question.trim() || asking) return
    const prompt = question.trim()
    const history = conversation
    const user: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: prompt, createdAt: new Date().toISOString() }
    setConversation((items) => [...items, user])
    setQuestion('')
    setAsking(true)
    try {
      const answer = await onAsk(prompt, history, includeImage && Boolean(capturedFrame))
      if (currentVideoId.current !== requestVideoId) return
      setConversation((items) => [...items, { id: crypto.randomUUID(), role: 'assistant', content: answer, createdAt: new Date().toISOString() }])
      setTab('records')
    } catch (error) {
      if (currentVideoId.current !== requestVideoId) return
      const message = error instanceof Error ? error.message : text.askFailed
      setConversation((items) => [...items, { id: crypto.randomUUID(), role: 'assistant', content: message, createdAt: new Date().toISOString() }])
    } finally {
      if (currentVideoId.current === requestVideoId) setAsking(false)
    }
  }

  return (
    <div className="video-context-panel">
      <div className="video-tabs">
        {(['context', 'chat', 'records'] as const).map((item) => <button type="button" key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{text.tabs[item]}</button>)}
      </div>
      {tab === 'context' && (
        <div className="video-context-view">
          {!video ? <div className="right-empty"><h3>{text.noVideoOpen}</h3></div> : <>
            <div className="context-row"><strong>{text.timestamp}</strong><span>{formatTimestamp(timestampSeconds)}</span></div>
            <div className="context-row"><strong>{text.transcript}</strong><span>{transcript.length ? text.segments(transcript.length) : text.unavailable}</span></div>
            <pre className="video-transcript-preview">{transcriptText || text.transcriptUnavailable}</pre>
            <div className="context-row"><strong>{text.currentFrame}</strong><span>{capturedFrame ? `${capturedFrame.width}x${capturedFrame.height}` : text.notCaptured}</span></div>
            {capturedFrame && <img className="video-context-image" src={capturedFrame.dataUrl} alt={text.currentFrameAlt} />}
            <div className="context-row"><strong>OCR</strong><span>{text.ocrDeferred}</span></div>
          </>}
        </div>
      )}
      {tab === 'chat' && (
        <div className="video-chat-view">
          <div className="chat-messages">
            {conversation.length === 0 && <p className="empty-copy">{text.chatEmpty}</p>}
            {conversation.map((message) => <div key={message.id} className={`chat-message ${message.role}`}><span>{message.role === 'user' ? text.you : 'AI'}</span><p>{message.content}</p></div>)}
            {asking && <div className="chat-message assistant pending"><span>AI</span><p>{text.asking}</p></div>}
          </div>
          {capturedFrame && <button type="button" className={`chat-attach-button ${includeImage ? 'active' : ''}`} onClick={() => setIncludeImage((value) => !value)}><Image size={14} />{includeImage ? text.imageIncluded : text.imageExcluded}</button>}
          <div className="chat-input">
            <textarea rows={2} value={question} placeholder={text.questionPlaceholder} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask() } }} />
            <button type="button" className="icon-button primary" disabled={busy || asking || !question.trim()} onClick={() => void ask()}><Send size={16} /></button>
          </div>
        </div>
      )}
      {tab === 'records' && (
        <div className="video-records-view">
          {knowledge.length === 0 && <p className="empty-copy">{text.recordsEmpty}</p>}
          {knowledge.map((item) => <VideoRecordCard key={item.id} item={item} onJump={onJump} onUpdate={onUpdateKnowledge} />)}
        </div>
      )}
    </div>
  )
}

function VideoRecordCard({ item, onJump, onUpdate }: { item: VideoKnowledgeItem; onJump(seconds: number): void; onUpdate(input: { id: string; userUnderstanding?: string; status?: VideoKnowledgeItem['status']; important?: boolean }): Promise<void> }): React.JSX.Element {
  const { language } = useI18n()
  const text = VIDEO_CONTEXT_TEXT[language]
  const [understanding, setUnderstanding] = useState(item.userUnderstanding ?? '')
  return (
    <div className="video-record-card">
      <button type="button" className="record-time" onClick={() => onJump(item.timestampSeconds)}>{formatTimestamp(item.timestampSeconds)}</button>
      <div className="record-status">
        <button type="button" title={text.important} className={item.important ? 'active' : ''} onClick={() => void onUpdate({ id: item.id, important: !item.important })}><Star size={14} /></button>
        <button type="button" title={text.unresolved} className={item.status === 'unresolved' ? 'active' : ''} onClick={() => void onUpdate({ id: item.id, status: 'unresolved' })}><Circle size={14} /></button>
        <button type="button" title={text.resolved} className={item.status === 'resolved' ? 'active' : ''} onClick={() => void onUpdate({ id: item.id, status: 'resolved' })}><Check size={14} /></button>
        <button type="button" title={text.dismissed} className={item.status === 'dismissed' ? 'active' : ''} onClick={() => void onUpdate({ id: item.id, status: 'dismissed' })}><XCircle size={14} /></button>
      </div>
      <strong>{item.question}</strong>
      <p>{item.answer}</p>
      <label className="field"><span>{text.myUnderstanding}</span><textarea rows={3} value={understanding} onChange={(event) => setUnderstanding(event.target.value)} /></label>
      <button type="button" className="button" onClick={() => void onUpdate({ id: item.id, userUnderstanding: understanding })}><Save size={14} />{text.save}</button>
    </div>
  )
}

const VIDEO_CONTEXT_TEXT = {
  'zh-CN': {
    tabs: { context: '上下文', chat: '对话', records: '记录' },
    noVideoOpen: '未打开视频',
    timestamp: '时间点',
    transcript: '字幕',
    segments: (count: number) => `${count} 段`,
    unavailable: '不可用',
    transcriptUnavailable: '暂无字幕',
    currentFrame: '当前画面',
    currentFrameAlt: '当前截取画面',
    notCaptured: '未截取',
    ocrDeferred: '暂缓：Knowex 暂无原生 OCR helper',
    chatEmpty: '围绕当前时间点、字幕或截取画面提问。',
    you: '你',
    asking: '正在读取视频上下文...',
    imageIncluded: '已附带画面',
    imageExcluded: '不附带画面',
    questionPlaceholder: '询问这个时刻...',
    recordsEmpty: 'AI 回答保存后会出现在这里。',
    askFailed: '视频提问失败。',
    important: '重要',
    unresolved: '未解决',
    resolved: '已解决',
    dismissed: '已忽略',
    myUnderstanding: '我的理解',
    save: '保存'
  },
  'en-US': {
    tabs: { context: 'Context', chat: 'Chat', records: 'Records' },
    noVideoOpen: 'No video open',
    timestamp: 'Timestamp',
    transcript: 'Transcript',
    segments: (count: number) => `${count} segments`,
    unavailable: 'Unavailable',
    transcriptUnavailable: 'Transcript unavailable',
    currentFrame: 'Current frame',
    currentFrameAlt: 'Current captured frame',
    notCaptured: 'Not captured',
    ocrDeferred: 'Deferred: no Knowex native OCR helper yet',
    chatEmpty: 'Ask about the current timestamp, transcript, or captured frame.',
    you: 'You',
    asking: 'Reading the video context...',
    imageIncluded: 'Image included',
    imageExcluded: 'Image excluded',
    questionPlaceholder: 'Ask about this moment...',
    recordsEmpty: 'Video knowledge records will appear after an AI answer is saved.',
    askFailed: 'Video Ask failed.',
    important: 'Important',
    unresolved: 'Unresolved',
    resolved: 'Resolved',
    dismissed: 'Dismissed',
    myUnderstanding: 'My Understanding',
    save: 'Save'
  }
} as const
