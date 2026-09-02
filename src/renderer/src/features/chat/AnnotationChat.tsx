/**
 * Annotation-scoped AI conversation with optional screenshot attachments.
 * RegionPanel owns note drafts and persistence; this component owns only the
 * question composer, request cancellation, and rendered conversation state.
 */
import { Bot, Image as ImageIcon, Paperclip, Send, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { annotationKind, type AITransport, type ChatMessage, type RegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { buildAnnotationAgentStartInput, cancelledAgentConversation, completedAgentConversation, createBufferedAgentEventRouter, isLocalAgentStreamingTransport, type BufferedAgentEventRouter } from './annotation-streaming'

interface Props {
  region: RegionRecord
  annotationContext: string
  conversation: ChatMessage[]
  onConversationChange(conversation: ChatMessage[]): void
  transientImages: TransientChatImage[]
  questionRequest?: { id: string; question: string }
  onRemoveTransientImage(id: string): void
  onAsk(region: RegionRecord, question: string, history: ChatMessage[], annotationContext: string, includeRegionImage: boolean, imageDataUrls: string[], requestId: string): Promise<string>
  onCancelAsk(requestId: string): Promise<void>
  onError(error: unknown): void
  aiTransport?: AITransport
}

export interface TransientChatImage {
  id: string
  dataUrl: string
}

export function AnnotationChat({ region, annotationContext, conversation, transientImages, questionRequest, onRemoveTransientImage, onConversationChange, onAsk, onCancelAsk, onError, aiTransport }: Props): React.JSX.Element {
  const { t } = useI18n()
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [streamingAssistant, setStreamingAssistant] = useState<ChatMessage>()
  const activeRequestId = useRef<string | undefined>(undefined)
  const activeMode = useRef<'legacy' | 'agent' | undefined>(undefined)
  const activeGeneration = useRef(0)
  const stopRequested = useRef(false)
  const unsubscribeAgent = useRef<(() => void) | undefined>(undefined)
  const agentRouter = useRef<BufferedAgentEventRouter | undefined>(undefined)
  const questionRef = useRef<HTMLTextAreaElement>(null)
  const isSnapshot = annotationKind(region) === 'snapshot'
  const [imageAttached, setImageAttached] = useState(isSnapshot)

  useEffect(() => {
    cancelOwnedAgentRequest(true)
    setQuestion('')
    setImageAttached(annotationKind(region) === 'snapshot')
    return () => cancelOwnedAgentRequest(false)
  }, [region.note.id])

  useEffect(() => {
    if (!questionRequest) return
    setQuestion(questionRequest.question)
    window.requestAnimationFrame(() => questionRef.current?.focus())
  }, [questionRequest?.id])

  const ask = async (): Promise<void> => {
    if (!question.trim() || asking || activeMode.current) return
    const prompt = question.trim()
    const user: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: prompt, createdAt: new Date().toISOString() }
    const assistant: ChatMessage = { id: crypto.randomUUID(), role: 'assistant', content: '', createdAt: new Date().toISOString() }
    const generation = activeGeneration.current + 1
    activeGeneration.current = generation
    stopRequested.current = false
    setQuestion('')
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
      const answer = await onAsk(region, prompt, conversation, annotationContext, imageAttached, transientImages.map((image) => image.dataUrl), requestId)
      onConversationChange([...conversation, user, { id: crypto.randomUUID(), role: 'assistant', content: answer, createdAt: new Date().toISOString() }])
    } catch {
      onConversationChange(conversation)
    } finally {
      setAsking(false)
      activeRequestId.current = undefined
      activeMode.current = undefined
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
        onConversationChange(cancelledAgentConversation(conversation, user))
        cleanup()
      },
      onFailed: (error) => {
        onError(new Error(error))
        onConversationChange(conversation)
        cleanup()
      }
    })
    agentRouter.current = router
    unsubscribeAgent.current = window.knowex.ai.agent.subscribe((event) => {
      if (activeGeneration.current === generation) router.accept(event)
    })

    try {
      const { requestId } = await window.knowex.ai.agent.start(buildAnnotationAgentStartInput(region, prompt, conversation, annotationContext, imageAttached, transientImages.map((image) => image.dataUrl)))
      if (activeGeneration.current !== generation) {
        await window.knowex.ai.agent.cancel(requestId).catch(() => undefined)
        return
      }
      activeRequestId.current = requestId
      router.bind(requestId)
      if (stopRequested.current) await window.knowex.ai.agent.cancel(requestId)
    } catch (error) {
      onConversationChange(conversation)
      onError(error)
      cleanup()
    }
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
      <div className="chat-messages">
        {conversation.length === 0 && <p className="empty-copy">{t('region.chatEmpty')}</p>}
        {conversation.map((message) => <div key={message.id} className={`chat-message ${message.role}`}><span>{message.role === 'user' ? t('region.you') : 'AI'}</span><p>{message.content}</p></div>)}
        {streamingAssistant && <div className="chat-message assistant pending"><span>AI</span><p>{streamingAssistant.content}<span aria-hidden="true">▌</span></p></div>}
        {asking && !streamingAssistant && <div className="chat-message assistant pending"><span>AI</span><p>{t('region.viewing')}</p></div>}
      </div>
      {(isSnapshot || transientImages.length > 0) && <div className="chat-attachment-strip">
        {isSnapshot && imageAttached && <div className="chat-image-tile primary"><img src={region.asset.previewDataUrl} alt={t('region.chatAttachment')} /><span><ImageIcon size={11} />{t('region.chatAttachment')}</span><button type="button" disabled={asking} title={t('region.chatDetach')} onClick={() => setImageAttached(false)}><X size={12} /></button></div>}
        {transientImages.map((image, index) => <div className="chat-image-tile" key={image.id}><img src={image.dataUrl} alt={t('region.systemScreenshot', { count: index + 1 })} /><span>{index + 1}</span><button type="button" disabled={asking} title={t('region.chatDetach')} onClick={() => onRemoveTransientImage(image.id)}><X size={12} /></button></div>)}
      </div>}
      {isSnapshot && !imageAttached && <button type="button" className="chat-attach-button" disabled={asking} onClick={() => setImageAttached(true)}><Paperclip size={14} />{t('region.chatAttach')}</button>}
      <div className="chat-input">
        <textarea ref={questionRef} rows={2} value={question} placeholder={t('region.questionPlaceholder')} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask() } }} />
        {asking
          ? <button type="button" className="icon-button" disabled={stopping} title={t('common.cancel')} aria-label={t('common.cancel')} onClick={() => void cancel()}><Square size={15} /></button>
          : <button type="button" className="icon-button primary" disabled={!question.trim()} onClick={() => void ask()}><Send size={16} /></button>}
      </div>
    </div>
  )

  function cancelOwnedAgentRequest(updateState: boolean): void {
    const requestId = activeRequestId.current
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
