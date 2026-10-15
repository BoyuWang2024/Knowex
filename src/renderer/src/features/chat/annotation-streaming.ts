/** Annotation streaming snapshots and terminal state; the panel owns persistence. */
import type { AgentStartInput } from '@shared/contracts/ipc'
import type { ChatMessage, RegionRecord } from '@shared/domain/models'
import { finalAgentAnswer as resolveFinalAgentAnswer } from '../ai/agent-stream-router'
export { createBufferedAgentEventRouter, finalAgentAnswer, isLocalAgentStreamingTransport, type BufferedAgentEventRouter } from '../ai/agent-stream-router'

export function buildAnnotationAgentStartInput(
  region: RegionRecord,
  question: string,
  history: ChatMessage[],
  annotationContext: string,
  includeRegionImage: boolean,
  imageDataUrls: string[]
): AgentStartInput {
  return {
    regionId: region.note.id,
    question,
    annotationContext,
    includeRegionImage,
    imageDataUrls,
    history: history.map(({ role, content }) => ({ role, content }))
  }
}

export function completedAgentConversation(
  conversation: ChatMessage[],
  user: ChatMessage,
  assistant: ChatMessage,
  completedOutput: string,
  streamedText: string
): ChatMessage[] {
  return [...conversation, user, { ...assistant, status: 'complete', content: resolveFinalAgentAnswer(completedOutput, streamedText) }]
}

export function cancelledAgentConversation(conversation: ChatMessage[], user: ChatMessage): ChatMessage[] {
  return [...conversation, user]
}
