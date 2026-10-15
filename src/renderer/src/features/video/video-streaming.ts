/** Shared video stream snapshots and terminal records. Failed answers retain a
 * durable status because renderer-only localOnly flags are not persisted by IPC. */
import type { AskVideoInput } from '@shared/contracts/ipc'
import type { CapturedFrame, ChatMessage, NormalizedRect, TranscriptSegment } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'

export type VideoAgentAskInput = Omit<AskVideoInput, 'requestId'>
export type VideoChatMessage = ChatMessage & { localOnly?: boolean }

interface VideoAskSnapshotInput {
  videoId: string
  question: string
  timestampSeconds: number
  transcript: TranscriptSegment[]
  ocrText?: string
  roi?: NormalizedRect
  capturedFrame?: CapturedFrame
  includeImage: boolean
  history: VideoChatMessage[]
}

export function buildVideoAskSnapshot(input: VideoAskSnapshotInput): VideoAgentAskInput {
  return {
    videoId: input.videoId,
    question: input.question,
    timestampSeconds: input.includeImage || input.ocrText ? input.capturedFrame?.timestampSeconds ?? input.timestampSeconds : input.timestampSeconds,
    transcriptText: input.transcript.map((segment) => `${formatTimestamp(segment.startTimeSeconds)} ${segment.text}`).join('\n'),
    ...(input.ocrText ? { ocrText: input.ocrText } : {}),
    includeImage: input.includeImage,
    imageDataUrl: input.includeImage ? input.capturedFrame?.dataUrl : undefined,
    roi: input.includeImage ? input.capturedFrame?.roi : input.roi,
    history: input.history.filter((message) => !message.localOnly).map(({ role, content }) => ({ role, content }))
  }
}

export function completedVideoConversation(
  conversation: VideoChatMessage[],
  user: ChatMessage,
  assistant: ChatMessage,
  answer: string
): VideoChatMessage[] {
  return [...conversation, user, { ...assistant, content: answer }]
}

export function cancelledVideoConversation(conversation: VideoChatMessage[], user: ChatMessage): VideoChatMessage[] {
  return [...conversation, user]
}

export function failedVideoConversation(
  conversation: VideoChatMessage[],
  user: ChatMessage,
  assistant: ChatMessage,
  error: unknown,
  fallback: string
): VideoChatMessage[] {
  const content = error instanceof Error ? error.message : typeof error === 'string' && error.trim() ? error : fallback
  return [...conversation, user, { ...assistant, content, status: 'failed', localOnly: true }]
}
