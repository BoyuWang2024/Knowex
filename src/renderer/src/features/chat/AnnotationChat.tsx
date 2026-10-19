/**
 * Annotation-scoped AI conversation with optional screenshot attachments.
 * RegionPanel owns note drafts and persistence; this component owns only the
 * question composer, request cancellation, and rendered conversation state.
 */
import type { AIInferenceOptions } from '@shared/domain/ai-inference'
import { Bot, Image as ImageIcon, Paperclip, Send, Square, X } from 'lucide-react'
import { ReadingAnswer } from './ReadingAnswer'
import { QuoteDraft } from './QuoteDraft'
import { composeQuotedQuestion } from './message-markdown'
import { useEffect, useRef, useState } from 'react'
import { annotationKind, type AITransport, type ChatMessage, type RegionRecord } from '@shared/domain/models'
import { conversationPath, conversationHeads, conversationHistory } from '@shared/domain/conversation'
import { ConversationMessage } from './ConversationMessage'
import { useI18n } from '../../i18n/I18nProvider'
import { buildAnnotationAgentStartInput, completedAgentConversation, createBufferedAgentEventRouter, isLocalAgentStreamingTransport, type BufferedAgentEventRouter } from './annotation-streaming'

interface Props {
  inference?: AIInferenceOptions
  draftScope?: string
  region: RegionRecord
  annotationContext: string
  conversation: ChatMessage[]
  onConversationChange(conversation: ChatMessage[]): void
  transientImages: TransientChatImage[]
  questionRequest?: { id: string; question: string }
  onRemoveTransientImage(id: string): void
  onAsk(region: RegionRecord, question: string, history: ChatMessage[], annotationContext: string, includeRegionImage: boolean, imageDataUrls: string[], requestId: string, inference?: AIInferenceOptions): Promise<string>
  onCancelAsk(requestId: string): Promise<void>
  onError(error: unknown): void
  aiLabel?: string
  aiTransport?: AITransport
  onExcerpt?(message: ChatMessage): Promise<void>
}

export interface TransientChatImage {
  id: string
  dataUrl: string
}

// Unsent questions survive tab switches during this app session. This bounded
// cache is scoped by workspace and note; no draft is implicitly sent or saved.
const composerDrafts = new Map<string, { question: string; quote?: string; imageAttached: boolean; head?: string | null; appliedRequestId?: string }>()

export function AnnotationChat({ inference, draftScope = '', region, annotationContext, conversation, transientImages, questionRequest, onRemoveTransientImage, onConversationChange, onAsk, onCancelAsk, onError, aiTransport, aiLabel, onExcerpt }: Props): React.JSX.Element {
  const { t, language } = useI18n()
  const draftKey = `${draftScope}:${region.note.id}`
  const savedComposer = composerDrafts.get(draftKey)
  const [head, setHead] = useState<string | null | undefined>(savedComposer?.head)
  const visible = conversationPath(conversation, head === undefined ? conversation.at(-1)?.id : head)
  const history = conversationHistory(visible)
  const [question, setQuestion] = useState(savedComposer?.question ?? '')
  const [quote, setQuote] = useState<string | undefined>(savedComposer?.quote)
  const [asking, setAsking] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [streamingAssistant, setStreamingAssistant] = useState<ChatMessage>()
  const activeRequestId = useRef<string | undefined>(undefined)
  const activeMode = useRef<'legacy' | 'agent' | undefined>(undefined)
  const activeGeneration = useRef(0)
  const stopRequested = useRef(false)
  const unsubscribeAgent = useRef<(() => void) | undefined>(undefined)
  const agentRouter = useRef<BufferedAgentEventRouter | undefined>(undefined)
  // Holds the owning note callback so unmount can persist a terminal record even
  // after RegionPanel has switched its active draft to another annotation.
  const persistInterrupted = useRef<(() => void) | undefined>(undefined)
  const questionRef = useRef<HTMLTextAreaElement>(null)
  const isSnapshot = annotationKind(region) === 'snapshot'
  const [imageAttached, setImageAttached] = useState(savedComposer?.imageAttached ?? isSnapshot)
  const [appliedRequestId, setAppliedRequestId] = useState(savedComposer?.appliedRequestId)
  useEffect(() => {
    composerDrafts.delete(draftKey)
    composerDrafts.set(draftKey, { question, quote, imageAttached, head, appliedRequestId })
    if (composerDrafts.size > 100) composerDrafts.delete(composerDrafts.keys().next().value!)
  }, [draftKey, question, quote, imageAttached, head, appliedRequestId])

  useEffect(() => {
    cancelOwnedAgentRequest(true)
    return () => cancelOwnedAgentRequest(false)
  }, [region.note.id])

  useEffect(() => {
    if (!questionRequest || questionRequest.id === appliedRequestId) return
    setAppliedRequestId(questionRequest.id)
    setQuote(undefined)
    setQuestion(questionRequest.question)
    window.requestAnimationFrame(() => questionRef.current?.focus())
  }, [questionRequest?.id])

  const ask = async (): Promise<void> => {
    if (!question.trim() || asking || activeMode.current || conversation.length > 998) return
    const prompt = composeQuotedQuestion(question, quote)
    const trace = { inference: inference ? { ...inference } : undefined, sourceId: region.asset.id, page: region.asset.anchor.pageOrSlide, evidence: region.asset.selectedText ?? '', annotation: annotationContext, noteUpdatedAt: region.note.updatedAt, transport: aiLabel ?? aiTransport, imageCount: transientImages.length + (imageAttached ? 1 : 0), historyIds: history.map(message => message.id) }
    const user: ChatMessage = { id: crypto.randomUUID(), parentId: history.at(-1)?.id ?? null, trace, status: 'complete', role: 'user', content: prompt, createdAt: new Date().toISOString() }
    const assistant: ChatMessage = { id: crypto.randomUUID(), parentId: user.id, trace: user.trace, role: 'assistant', content: '', createdAt: new Date().toISOString() }
    persistInterrupted.current = () => onConversationChange([...conversation, user, { ...assistant, status: 'cancelled', content: language === 'en-US' ? 'Stopped when leaving this conversation. Question and evidence retained.' : '离开会话时已停止，问题与依据已保留。' }])
    setHead(undefined)
    const generation = activeGeneration.current + 1
    activeGeneration.current = generation
    stopRequested.current = false
    setQuestion('')
    setQuote(undefined)
    setAsking(true)
    setStopping(false)
    if (isLocalAgentStreamingTransport(aiTransport)) {
      await askLocalAgent(prompt, user, assistant, generation)
      return
    }

    const requestId = crypto.randomUUID()
    activeRequestId.current = requestId
    activeMode.current = 'legacy'
    onConversationChange([...conversation, user])
    try {
      const answer = await onAsk(region, prompt, history, annotationContext, imageAttached, transientImages.map((image) => image.dataUrl), requestId, inference)
      if (activeGeneration.current !== generation) return
      onConversationChange([...conversation, user, { ...assistant, status: 'complete', content: answer }])
    } catch {
      if (activeGeneration.current !== generation) return
      onConversationChange([...conversation, user, { ...assistant, status: stopRequested.current ? 'cancelled' : 'failed', content: language === 'en-US' ? 'Request unfinished. Your question and evidence are retained.' : '本轮未完成，问题与依据已保留，可编辑问题后重试。' }])
      setQuestion(question)
      setQuote(quote)
    } finally {
      if (activeGeneration.current === generation) {
        persistInterrupted.current = undefined
        setAsking(false)
        activeRequestId.current = undefined
        activeMode.current = undefined
      }
    }
  }

  const askLocalAgent = async (prompt: string, user: ChatMessage, assistant: ChatMessage, generation: number): Promise<void> => {
    activeMode.current = 'agent'
    setStreamingAssistant(assistant)
    onConversationChange([...conversation, user])
    let streamedText = ''
    let cleaned = false
    const cleanup = (): void => {
      if (cleaned) return
      cleaned = true
      agentRouter.current?.close()
      agentRouter.current = undefined
      unsubscribeAgent.current?.()
      unsubscribeAgent.current = undefined
      if (activeGeneration.current === generation) {
        persistInterrupted.current = undefined
        activeRequestId.current = undefined
        activeMode.current = undefined
        stopRequested.current = false
        setAsking(false)
        setStopping(false)
        setStreamingAssistant(undefined)
      }
    }
    const writeAssistant = (content: string): void => {
      if (activeGeneration.current !== generation) return
      persistInterrupted.current = () => onConversationChange([...conversation, user, { ...assistant, status: 'cancelled', content: content || (language === 'en-US' ? 'Stopped' : '已停止') }])
      setStreamingAssistant({ ...assistant, content })
    }

    const router = createBufferedAgentEventRouter({
      onText: (delta) => {
        streamedText += delta
        writeAssistant(streamedText)
      },
      onCompleted: (output) => {
        onConversationChange(completedAgentConversation(conversation, user, assistant, output, streamedText))
        cleanup()
      },
      onCancelled: () => {
        onConversationChange([...conversation, user, { ...assistant, status: 'cancelled', content: streamedText || (language === 'en-US' ? 'Stopped' : '已停止') }])
        cleanup()
      },
      onFailed: (error) => {
        onError(new Error(error))
        onConversationChange([...conversation, user, { ...assistant, status: 'failed', content: language === 'en-US' ? 'Request failed; context retained.' : '请求失败，依据已保留。' }])
        cleanup()
      }
    })
    agentRouter.current = router
    unsubscribeAgent.current = window.knowex.ai.agent.subscribe((event) => {
      if (activeGeneration.current === generation) router.accept(event)
    })

    try {
      const requestId = crypto.randomUUID()
      activeRequestId.current = requestId
      router.bind(requestId)
      await window.knowex.ai.agent.start({ ...buildAnnotationAgentStartInput(region, prompt, history, annotationContext, imageAttached, transientImages.map((image) => image.dataUrl)), requestId, inference })
      if (activeGeneration.current !== generation) {
        await window.knowex.ai.agent.cancel(requestId).catch(() => undefined)
        return
      }
      if (cleaned) return
      if (stopRequested.current) await window.knowex.ai.agent.cancel(requestId)
    } catch (error) {
      if (activeGeneration.current !== generation) return
      if (stopRequested.current) {
        onConversationChange([...conversation, user, { ...assistant, status: 'cancelled', content: streamedText || (language === 'en-US' ? 'Stopped' : '已停止') }])
      } else {
        onConversationChange([...conversation, user, { ...assistant, status: 'failed', content: language === 'en-US' ? 'Request failed; context retained.' : '请求失败，依据已保留。' }])
        onError(error)
      }
      cleanup()
    }
  }

  // Optional second call is explicitly initiated, never overwrites raw output.
  const polish = async (message: ChatMessage): Promise<void> => {
    if (asking || activeMode.current) return
    const requestId = crypto.randomUUID()
    const generation = activeGeneration.current
    activeRequestId.current = requestId
    activeMode.current = 'legacy'
    setAsking(true)
    try {
      const result = await onAsk(region, '请仅排版整理下列回答：使用清晰的 Markdown 标题、段落、列表及 LaTeX 公式。不得改变事实、数字、引用、结论或不确定性。不增加任何新内容。仅返回整理后的文本。\n\n' + message.content, [], '', false, [], requestId, inference)
      if (generation !== activeGeneration.current) return
      // Numeric tokens must remain unchanged; otherwise keep the local rendering.
      const numbers = (text: string): string => (text.match(/\d+(?:\.\d+)?/g) ?? []).sort().join('|')
      if (numbers(result) !== numbers(message.content)) throw new Error(language === 'en-US' ? 'Numbers changed; original retained.' : '整理结果中的数字发生变化，已保留原始回答与本地排版。')
      onConversationChange(conversation.map(item => item.id === message.id ? { ...item, readingContent: result, readingUpdatedAt: new Date().toISOString() } : item))
    } catch (error) { onError(error) } finally { if (generation === activeGeneration.current) { setAsking(false); activeMode.current = undefined; activeRequestId.current = undefined } }
  }

  const cancel = async (): Promise<void> => {
    if (stopping) return
    const requestId = activeRequestId.current
    setStopping(true)
    stopRequested.current = true
    if (activeMode.current === 'agent') {
      if (requestId) await window.knowex.ai.agent.cancel(requestId).catch(onError)
      return
    }
    if (requestId) await onCancelAsk(requestId)
  }

  return (
    <div className="chat-section">
      <div className="section-label"><Bot size={14} /> {t('region.chat')}</div>
      <label className="field"><span>{language === 'en-US' ? 'Conversation / branch' : '会话 / 分支历史'}</span><select disabled={asking} value={head === undefined ? conversation.at(-1)?.id ?? '' : head ?? ''} onChange={(event) => setHead(event.target.value || null)}><option value="">{language === 'en-US' ? 'New conversation' : '新话题'}</option>{head && !conversationHeads(conversation).some(message => message.id === head) && <option value={head}>{language === 'en-US' ? 'Branch from selected turn' : '从选定轮次继续'}</option>}{conversationHeads(conversation).map(message => <option key={message.id} value={message.id}>{new Date(message.createdAt).toLocaleString()} · {message.content.slice(0, 70)}</option>)}</select></label>
      <div className="chat-messages">
        {visible.map((message) => <ConversationMessage key={message.id} message={message} onPolish={asking ? undefined : (message) => void polish(message)} onExcerpt={onExcerpt} onQuote={(text) => { setQuote(text); questionRef.current?.focus() }} onBranch={asking ? undefined : (selected) => { const path = conversationPath(conversation, selected.id); const source = selected.role === 'user' ? selected : path.slice(0, -1).reverse().find(item => item.role === 'user'); if (!source) return; const before = conversationPath(conversation, source.id).at(-2)?.id ?? null; setHead(before); setQuote(undefined); setQuestion(source.content); questionRef.current?.focus() }} />)}
        {streamingAssistant && <div className="chat-message assistant pending"><span>AI</span><ReadingAnswer content={streamingAssistant.content} /><span aria-hidden="true">▌</span></div>}
        {asking && !streamingAssistant && <div className="chat-message assistant pending"><span>AI</span><p>{t('region.viewing')}</p></div>}
      </div>
      {(isSnapshot || transientImages.length > 0) && <div className="chat-attachment-strip">
        {isSnapshot && imageAttached && <div className="chat-image-tile primary"><img src={region.asset.previewDataUrl} alt={t('region.chatAttachment')} /><span><ImageIcon size={11} />{t('region.chatAttachment')}</span><button type="button" disabled={asking} title={t('region.chatDetach')} onClick={() => setImageAttached(false)}><X size={12} /></button></div>}
        {transientImages.map((image, index) => <div className="chat-image-tile" key={image.id}><img src={image.dataUrl} alt={t('region.systemScreenshot', { count: index + 1 })} /><span>{index + 1}</span><button type="button" disabled={asking} title={t('region.chatDetach')} onClick={() => onRemoveTransientImage(image.id)}><X size={12} /></button></div>)}
      </div>}
      {isSnapshot && !imageAttached && <button type="button" className="chat-attach-button" disabled={asking} onClick={() => setImageAttached(true)}><Paperclip size={14} />{t('region.chatAttach')}</button>}
      {conversation.length > 998 && <p role="status">{language === 'en-US' ? 'This annotation has reached its 1000-message limit. Create another annotation to continue; existing history is retained.' : '此批注已达到 1000 条消息上限，请新建批注继续；已有历史完整保留。'}</p>}
      <>{quote && <QuoteDraft text={quote} onRemove={() => setQuote(undefined)} />}<div className="chat-input">
        <textarea ref={questionRef} rows={2} value={question} placeholder={t('region.questionPlaceholder')} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void ask() } }} />
        {asking
          ? <button type="button" className="icon-button" disabled={stopping} title={t('common.cancel')} aria-label={t('common.cancel')} onClick={() => void cancel()}><Square size={15} /></button>
          : <button type="button" className="icon-button primary" aria-label={language === 'en-US' ? 'Send' : '发送'} title={language === 'en-US' ? 'Send (Ctrl / ⌘ + Enter)' : '发送（Ctrl / ⌘ + Enter）'} disabled={!question.trim() || conversation.length > 998} onClick={() => void ask()}><Send size={16} /></button>}
      </div></>
    </div>
  )

  function cancelOwnedAgentRequest(updateState: boolean): void {
    persistInterrupted.current?.()
    persistInterrupted.current = undefined
    const requestId = activeRequestId.current
    if (activeMode.current === 'legacy' && requestId) void onCancelAsk(requestId).catch(() => undefined)
    if (activeMode.current === 'agent' && requestId) void window.knowex.ai.agent.cancel(requestId).catch(() => undefined)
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
