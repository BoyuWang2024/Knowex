/** Video right panel; shows timestamp context, transcript, Ask UI, and persisted Video knowledge records. */
import { Bot, Check, Circle, Image, Save, Send, Square, Star, XCircle } from 'lucide-react'
import { QuoteDraft } from '../chat/QuoteDraft'
import { composeQuotedQuestion } from '../chat/message-markdown'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AITransport, AskVideoResult, CapturedFrame, ChatMessage, TranscriptSegment, VideoKnowledgeItem, VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
import { conversationHistory } from '@shared/domain/conversation'
import { ReadingAnswer } from '../chat/ReadingAnswer'
import { ConversationMessage } from '../chat/ConversationMessage'
import { useI18n } from '../../i18n/I18nProvider'
import { createBufferedAgentEventRouter, finalAgentAnswer, isLocalAgentStreamingTransport, startBufferedAgentStream, type BufferedAgentEventRouter } from '../ai/agent-stream-router'
import { cancelledVideoConversation, completedVideoConversation, failedVideoConversation, type VideoChatMessage } from './video-streaming'
import { ImageOcrPanel } from '../ai/ImageOcrPanel'

interface VideoAgentAskSession {
  requestId: string
  videoId: string
  complete(answer: string): Promise<AskVideoResult>
}

interface Props {
  ocrText: string
  onOcrText(text: string): void
  onConfigureAI(): void
  section?: 'context' | 'chat' | 'records'
  video: VideoRecord | null
  timestampSeconds: number
  transcript: TranscriptSegment[]
  capturedFrame?: CapturedFrame
  knowledge: VideoKnowledgeItem[]
  busy: boolean
  aiTransport?: AITransport
  onAsk(question: string, history: ChatMessage[], includeImage: boolean, requestId: string): Promise<string>
  onStartAgentAsk(question: string, history: ChatMessage[], includeImage: boolean, requestId: string): Promise<VideoAgentAskSession>
  onUpdateKnowledge(input: { id: string; userUnderstanding?: string; status?: VideoKnowledgeItem['status']; important?: boolean }): Promise<void>
  onJump(seconds: number): void
}

export function VideoContextPanel({ ocrText, onOcrText, onConfigureAI, section, video, timestampSeconds, transcript, capturedFrame, knowledge, busy, aiTransport, onAsk, onStartAgentAsk, onUpdateKnowledge, onJump }: Props): React.JSX.Element {
  const { language } = useI18n()
  const text = VIDEO_CONTEXT_TEXT[language]
  const [tab, setTab] = useState<'context' | 'chat' | 'records'>('context')
  useEffect(() => { if (section) setTab(section) }, [section])
  const [question, setQuestion] = useState('')
  const [quote, setQuote] = useState<string>()
  const questionRef = useRef<HTMLTextAreaElement>(null)
  const historyRef = useRef<HTMLDivElement>(null)
  const followTail = useRef(true)
  const [conversation, setConversationState] = useState<VideoChatMessage[]>([])
  const conversationRef = useRef<VideoChatMessage[]>([])
  const [saveError, setSaveError] = useState('')
  const setConversation = (next: VideoChatMessage[] | ((current: VideoChatMessage[]) => VideoChatMessage[])): void => {
    const messages = typeof next === 'function' ? next(conversationRef.current) : next
    conversationRef.current = messages
    setConversationState(messages)
    if (video) void window.knowex.video.saveConversation({ videoId: video.videoId, conversation: messages }).then(() => setSaveError('')).catch(error => setSaveError(String(error)))
  }
  const [asking, setAsking] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [streamingAssistant, setStreamingAssistant] = useState<ChatMessage>()
  const [includeImage, setIncludeImage] = useState(true)
  const currentVideoId = useRef<string | null>(null)
  const activeMode = useRef<'legacy' | 'agent' | undefined>(undefined)
  const activeRequestId = useRef<string | undefined>(undefined)
  const activeGeneration = useRef(0)
  const stopRequested = useRef(false)
  const unsubscribeAgent = useRef<(() => void) | undefined>(undefined)
  const agentRouter = useRef<BufferedAgentEventRouter | undefined>(undefined)

  useEffect(() => {
    cancelOwnedRequest(true)
    currentVideoId.current = video?.videoId ?? null
    followTail.current = true
    conversationRef.current = video?.conversation ?? []
    setConversationState(conversationRef.current)
    setQuestion('')
    setQuote(undefined)
    setAsking(false)
    return () => cancelOwnedRequest(false)
  }, [video?.videoId])
  const transcriptText = useMemo(() => transcript.map((segment) => `${formatTimestamp(segment.startTimeSeconds)} ${segment.text}`).join('\n'), [transcript])

  const ask = async (): Promise<void> => {
    const requestVideoId = video?.videoId
    if (!requestVideoId || !question.trim() || asking || activeMode.current || conversation.length > 998) return
    const prompt = composeQuotedQuestion(question, quote)
    followTail.current = true
    const history = conversationHistory(conversation)
    const user: ChatMessage = { id: crypto.randomUUID(), role: 'user', trace: { sourceId: `${video!.videoId} @ ${formatTimestamp(timestampSeconds)}`, page: 1, evidence: transcriptText, annotation: '', noteUpdatedAt: new Date().toISOString(), transport: aiTransport, imageCount: includeImage && capturedFrame ? 1 : 0, historyIds: history.map(message => message.id) }, content: prompt, createdAt: new Date().toISOString() }
    const assistant: ChatMessage = { id: crypto.randomUUID(), role: 'assistant', parentId: user.id, trace: user.trace, content: '', createdAt: new Date().toISOString() }
    const generation = activeGeneration.current + 1
    activeGeneration.current = generation
    stopRequested.current = false
    setQuestion('')
    setQuote(undefined)
    setAsking(true)
    setStopping(false)
    if (isLocalAgentStreamingTransport(aiTransport)) {
      await askLocalAgent(requestVideoId, prompt, history, user, assistant, generation)
      return
    }

    activeMode.current = 'legacy'
    const requestId = crypto.randomUUID()
    activeRequestId.current = requestId
    setConversation((items) => [...items, user])
    try {
      const answer = await onAsk(prompt, history, includeImage && Boolean(capturedFrame), requestId)
      if (activeGeneration.current !== generation || currentVideoId.current !== requestVideoId) return
      setConversation((items) => [...items, { ...assistant, content: answer }])
      setTab('chat')
    } catch (error) {
      if (activeGeneration.current !== generation || currentVideoId.current !== requestVideoId) return
      if (stopRequested.current) return
      setConversation((items) => [...items, { ...assistant, status: 'failed', content: error instanceof Error ? error.message : text.askFailed }])
    } finally {
      if (activeGeneration.current === generation) {
        if (currentVideoId.current === requestVideoId) setAsking(false)
        activeMode.current = undefined
        activeRequestId.current = undefined
        stopRequested.current = false
        setStopping(false)
      }
    }
  }

  const askLocalAgent = async (requestVideoId: string, prompt: string, history: ChatMessage[], user: ChatMessage, assistant: ChatMessage, generation: number): Promise<void> => {
    activeMode.current = 'agent'
    const provisionalRequestId = crypto.randomUUID()
    activeRequestId.current = provisionalRequestId
    setStreamingAssistant(assistant)
    setConversation(cancelledVideoConversation(conversation, user))
    let streamedText = ''
    let cleaned = false
    let agentAsk: VideoAgentAskSession | undefined
    const cleanup = (): void => {
      if (cleaned) return
      cleaned = true
      if (activeGeneration.current !== generation) return
      agentRouter.current?.close()
      agentRouter.current = undefined
      unsubscribeAgent.current?.()
      unsubscribeAgent.current = undefined
      if (activeGeneration.current === generation) {
        activeRequestId.current = undefined
        activeMode.current = undefined
        stopRequested.current = false
        setAsking(false)
        setStopping(false)
        setStreamingAssistant(undefined)
      }
    }
    const finalizeCompleted = async (output: string): Promise<void> => {
      if (activeGeneration.current !== generation || currentVideoId.current !== requestVideoId || !agentAsk) return
      const answer = finalAgentAnswer(output, streamedText)
      try {
        const saved = await agentAsk.complete(answer)
        if (activeGeneration.current !== generation || currentVideoId.current !== requestVideoId) return
        setConversation(completedVideoConversation(conversation, user, assistant, saved.answer))
        setTab('chat')
      } catch (error) {
        if (activeGeneration.current === generation && currentVideoId.current === requestVideoId) setConversation(failedVideoConversation(conversation, user, assistant, error, text.askFailed))
      } finally {
        cleanup()
      }
    }
    const router = createBufferedAgentEventRouter({
      onText: (delta) => {
        streamedText += delta
        if (activeGeneration.current === generation && currentVideoId.current === requestVideoId) setStreamingAssistant({ ...assistant, content: streamedText })
      },
      onCompleted: (output) => {
        void finalizeCompleted(output)
      },
      onCancelled: () => {
        if (activeGeneration.current === generation && currentVideoId.current === requestVideoId) setConversation(cancelledVideoConversation(conversation, user))
        cleanup()
      },
      onFailed: (error) => {
        if (activeGeneration.current === generation && currentVideoId.current === requestVideoId) setConversation(failedVideoConversation(conversation, user, assistant, error, text.askFailed))
        cleanup()
      }
    })
    agentRouter.current = router
    const stream = startBufferedAgentStream({
      router,
      subscribe: window.knowex.ai.agent.subscribe,
      start: () => onStartAgentAsk(prompt, history, includeImage && Boolean(capturedFrame), provisionalRequestId)
    })
    unsubscribeAgent.current = stream.unsubscribe

    try {
      agentAsk = await stream.started
      if (activeGeneration.current !== generation || currentVideoId.current !== requestVideoId) {
        await window.knowex.ai.agent.cancel(agentAsk.requestId).catch(() => undefined)
        return
      }
      router.bind(agentAsk.requestId)
      if (!cleaned && stopRequested.current) await window.knowex.ai.agent.cancel(agentAsk.requestId)
    } catch (error) {
      if (activeGeneration.current === generation && currentVideoId.current === requestVideoId) setConversation(stopRequested.current ? cancelledVideoConversation(conversation, user) : failedVideoConversation(conversation, user, assistant, error, text.askFailed))
      cleanup()
    }
  }

  const cancel = async (): Promise<void> => {
    if (stopping) return
    setStopping(true)
    stopRequested.current = true
    const requestId = activeRequestId.current
    if (requestId) {
      const result = await (activeMode.current === 'agent' ? window.knowex.ai.agent.cancel(requestId) : window.knowex.video.cancel(requestId)).catch(() => ({ cancelled: false }))
      // The provider may already have finished and its note may be committing.
      // An unsuccessful cancellation must not suppress a real subsequent error.
      if (!result.cancelled && activeRequestId.current === requestId) { stopRequested.current = false; setStopping(false) }
    }
  }

  // Follow new output only while the user is at the end. Reading older turns
  // never moves the composer or forces the history back to the newest reply.
  useLayoutEffect(() => {
    const history = historyRef.current
    if (history && followTail.current) history.scrollTop = history.scrollHeight
  }, [tab, conversation, streamingAssistant?.content, asking])

  return (
    <div className="video-context-panel">
      <div className="video-panel-heading">
        {saveError && <p className="inline-error" role="alert">{saveError}<button className="button" onClick={() => setConversation(conversationRef.current)}>{language === 'en-US' ? 'Retry save' : '重试保存'}</button></p>}
        <div className="video-tabs">
          {(['context', 'chat', 'records'] as const).map((item) => <button type="button" key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{text.tabs[item]}</button>)}
        </div>
      </div>
      {tab === 'context' && (
        <div className="video-context-view">
          {!video ? <div className="right-empty"><h3>{text.noVideoOpen}</h3></div> : <>
            <div className="context-row"><strong>{text.timestamp}</strong><span>{formatTimestamp(timestampSeconds)}</span></div>
            <div className="context-row"><strong>{text.transcript}</strong><span>{transcript.length ? text.segments(transcript.length) : text.unavailable}</span></div>
            <pre className="video-transcript-preview">{transcriptText || text.transcriptUnavailable}</pre>
            <div className="context-row"><strong>{text.currentFrame}</strong><span>{capturedFrame ? `${capturedFrame.width}x${capturedFrame.height}` : text.notCaptured}</span></div>
            {capturedFrame && <img className="video-context-image" src={capturedFrame.dataUrl} alt={text.currentFrameAlt} />}
            {capturedFrame && <ImageOcrPanel key={capturedFrame.id} imageDataUrl={capturedFrame.dataUrl} applyLabel={language === 'en-US' ? 'Use as question context' : '用作提问依据'} onApply={onOcrText} onConfigure={onConfigureAI} />}
            {ocrText && <div className="video-ocr-evidence"><label className="field"><span>{language === 'en-US' ? 'OCR context' : 'OCR 提问依据'}</span><textarea rows={4} value={ocrText} maxLength={40000} onChange={event => onOcrText(event.target.value)} /></label><button className="button" onClick={() => onOcrText('')}>{language === 'en-US' ? 'Remove OCR context' : '移除 OCR 依据'}</button></div>}
          </>}
        </div>
      )}
      {tab === 'chat' && (
        <div className="video-chat-view">
          <div className="chat-messages" ref={historyRef} onScroll={event => { const node = event.currentTarget; followTail.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32 }}>
            {conversation.map((message) => <ConversationMessage key={message.id} message={message} onQuote={(value) => { setQuote(value); questionRef.current?.focus() }} />)}
            {streamingAssistant && <div className="chat-message assistant pending"><span>AI</span><ReadingAnswer content={streamingAssistant.content} /><span aria-hidden="true">▌</span></div>}
            {asking && !streamingAssistant && <div className="chat-message assistant pending"><span>AI</span><p>{text.asking}</p></div>}
          </div>
          <div className="video-chat-composer">
            <div className="video-chat-options">
              {capturedFrame && <button type="button" className={`chat-attach-button ${includeImage ? 'active' : ''}`} disabled={asking} onClick={() => setIncludeImage((value) => !value)}><Image size={14} />{includeImage ? text.imageIncluded : text.imageExcluded}</button>}
              {capturedFrame && <button className="button" onClick={() => setTab('context')}>{ocrText ? (language === 'en-US' ? 'Review OCR context' : '查看 OCR 依据') : (language === 'en-US' ? 'Recognize frame text' : '识别画面文字')}</button>}
            </div>
            {conversation.length > 998 && <p role="status">{language === 'en-US' ? 'This video has reached its 1000-message limit. Existing history is retained.' : '此视频已达到 1000 条消息上限，已有历史完整保留。'}</p>}
            {quote && <QuoteDraft text={quote} onRemove={() => setQuote(undefined)} />}
            <div className="chat-input">
              <textarea ref={questionRef} rows={2} value={question} placeholder={text.questionPlaceholder} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void ask() } }} />
              {asking
                ? <button type="button" className="icon-button" disabled={stopping} title={text.stop} aria-label={text.stop} onClick={() => void cancel()}><Square size={15} /></button>
                : <button type="button" className="icon-button primary" aria-label={language === 'en-US' ? 'Send' : '发送'} disabled={busy || asking || !question.trim() || conversation.length > 998} onClick={() => void ask()}><Send size={16} /></button>}
            </div>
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

  function cancelOwnedRequest(updateState: boolean): void {
    const requestId = activeRequestId.current
    if (requestId) void (activeMode.current === 'agent' ? window.knowex.ai.agent.cancel(requestId) : window.knowex.video.cancel(requestId)).catch(() => undefined)
    agentRouter.current?.close()
    agentRouter.current = undefined
    unsubscribeAgent.current?.()
    unsubscribeAgent.current = undefined
    activeRequestId.current = undefined
    activeMode.current = undefined
    activeGeneration.current += 1
    stopRequested.current = false
    if (updateState) {
      setAsking(false)
      setStopping(false)
      setStreamingAssistant(undefined)
    }
  }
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
      <ReadingAnswer content={item.answer ?? ''} />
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
    chatEmpty: '围绕当前时间点、字幕或截取画面提问。',
    you: '你',
    asking: '正在读取视频上下文...',
    stop: '停止',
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
    chatEmpty: 'Ask about the current timestamp, transcript, or captured frame.',
    you: 'You',
    asking: 'Reading the video context...',
    stop: 'Stop',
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
