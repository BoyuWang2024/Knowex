/** Video IPC registrar; validates renderer input, trusts only app frames, and delegates all work to VideoService. */
import { z } from 'zod'
import { saveVideoConversationInputSchema, askVideoInputSchema, captureVideoFrameInputSchema, completeVideoAgentAskInputSchema, importTranscriptInputSchema, openVideoInputSchema, updateVideoKnowledgeInputSchema, updateVideoPositionInputSchema, videoAgentAskInputSchema } from '../../shared/contracts/ipc'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'
import { registerTrustedHandler } from './trusted-ipc-sender'

export function registerVideoHandlers({ video, agentSessions }: AppServices): void {
  registerTrustedHandler(IPC_CHANNELS.videoOpen, (_, input: unknown) => video.open(openVideoInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoList, () => video.list())
  registerTrustedHandler(IPC_CHANNELS.videoUpdatePosition, (_, input: unknown) => video.updatePosition(updateVideoPositionInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoCaptureFrame, (event, input: unknown) => video.captureFrame(event.sender, captureVideoFrameInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoAsk, (_, input: unknown) => video.ask(askVideoInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoAgentAskStart, async (event, input: unknown) => {
    const parsed = videoAgentAskInputSchema.parse(input)
    const prepared = await video.prepareAgentAsk(parsed)
    return agentSessions.startPrepared(event.sender, prepared, {
      onStarted: (requestId) => video.registerPendingAgentAsk(requestId, event.sender.id, parsed),
      onTerminal: (requestId, terminal, delivered) => {
        if (!delivered || terminal.type !== 'completed') video.discardAgentAsk(requestId)
      }
    })
  })
  registerTrustedHandler(IPC_CHANNELS.videoAgentAskComplete, (event, input: unknown) => video.completeAgentAsk(completeVideoAgentAskInputSchema.parse(input), event.sender.id))
  registerTrustedHandler(IPC_CHANNELS.videoCancelAsk, (_, input: unknown) => {
    const { requestId } = z.object({ requestId: z.string().trim().min(1).max(120) }).parse(input)
    return video.cancel(requestId)
  })
  registerTrustedHandler(IPC_CHANNELS.videoKnowledgeList, (_, videoId: unknown) => video.listKnowledge(z.string().trim().min(11).max(32).parse(videoId)))
  registerTrustedHandler(IPC_CHANNELS.videoConversationSave, (_, input: unknown) => video.saveConversation(saveVideoConversationInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoKnowledgeUpdate, (_, input: unknown) => video.updateKnowledge(updateVideoKnowledgeInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoTranscriptImport, (_, input: unknown) => video.importTranscript(importTranscriptInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoTranscriptWindow, (_, input: unknown) => {
    const parsed = z.object({
      videoId: z.string().trim().min(11).max(32),
      timestampSeconds: z.number().min(0).max(24 * 60 * 60)
    }).parse(input)
    return video.transcriptWindow(parsed.videoId, parsed.timestampSeconds)
  })
}
